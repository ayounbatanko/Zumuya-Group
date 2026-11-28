-- ZUMUYA GROUP — correctif du circuit Abonnement Pro (schéma natif actuellement déployé)
-- Additif : aucune table ni donnée existante n'est supprimée.
-- Les fonctions exposées vérifient systématiquement le propriétaire de l'organisation
-- ou le propriétaire de la plateforme avant toute opération sensible.

create or replace function public.zrh_subscription_portal(p_org_id uuid)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_org public.rg_organizations%rowtype; v_sub jsonb; v_req jsonb; v_plans jsonb; v_methods jsonb;
begin
 select * into v_org from public.rg_organizations where id=p_org_id;
 if not found then raise exception 'Organisation introuvable'; end if;
 if v_org.owner_id <> auth.uid() and not public.z_hosp_is_owner(p_org_id) then raise exception 'Accès réservé au responsable de cet établissement'; end if;
 select to_jsonb(s) into v_sub from public.zrh_subscriptions s where s.org_id=p_org_id;
 select to_jsonb(r) into v_req from public.zrh_subscription_requests r where r.org_id=p_org_id and r.status not in ('approved','rejected','cancelled') order by r.created_at desc limit 1;
 select coalesce(jsonb_agg(to_jsonb(p) order by p.months),'[]'::jsonb) into v_plans from public.zrh_subscription_plans p where p.service_type=v_org.organization_type and p.active=true;
 select coalesce(jsonb_agg(to_jsonb(m) order by m.name),'[]'::jsonb) into v_methods from public.zrh_subscription_payment_methods m where m.active=true;
 return jsonb_build_object('subscription',coalesce(v_sub,'{}'::jsonb),'latest_request',v_req,'plans',v_plans,'methods',v_methods);
end $$;

create or replace function public.zrh_subscription_request(p_org_id uuid,p_months integer)
returns uuid language plpgsql security definer set search_path=public
as $$
declare v_org public.rg_organizations%rowtype; v_plan public.zrh_subscription_plans%rowtype; v_id uuid;
begin
 select * into v_org from public.rg_organizations where id=p_org_id;
 if not found then raise exception 'Organisation introuvable'; end if;
 if v_org.owner_id <> auth.uid() and not public.z_hosp_is_owner(p_org_id) then raise exception 'Accès refusé'; end if;
 select * into v_plan from public.zrh_subscription_plans where service_type=v_org.organization_type and months=p_months and active=true;
 if not found then raise exception 'Formule Pro introuvable'; end if;
 if exists(select 1 from public.zrh_subscription_requests where org_id=p_org_id and status in ('pending','instructions_sent','payment_submitted','awaiting_payment','paid')) then raise exception 'Une demande Pro est déjà en cours'; end if;
 insert into public.zrh_subscription_requests(org_id,service_type,plan_id,months,amount_minor,currency_code,status,requested_by)
 values(p_org_id,v_org.organization_type,v_plan.id,v_plan.months,v_plan.amount_minor,v_plan.currency_code,'pending',auth.uid()) returning id into v_id;
 insert into public.zrh_subscription_events(org_id,request_id,actor_id,event,details) values(p_org_id,v_id,auth.uid(),'request_created',jsonb_build_object('months',p_months));
 return v_id;
end $$;

create or replace function public.zrh_subscription_submit_payment(p_request_id uuid,p_method_id uuid,p_reference text,p_note text default null)
returns boolean language plpgsql security definer set search_path=public
as $$
declare v_req public.zrh_subscription_requests%rowtype; v_method public.zrh_subscription_payment_methods%rowtype;
begin
 select * into v_req from public.zrh_subscription_requests where id=p_request_id for update;
 if not found then raise exception 'Demande introuvable'; end if;
 if not exists(select 1 from public.rg_organizations o where o.id=v_req.org_id and o.owner_id=auth.uid()) and not public.z_hosp_is_owner(v_req.org_id) then raise exception 'Accès refusé'; end if;
 select * into v_method from public.zrh_subscription_payment_methods where id=p_method_id and active=true;
 if not found then raise exception 'Moyen de paiement indisponible'; end if;
 if coalesce(trim(p_reference),'')='' then raise exception 'Référence de paiement obligatoire'; end if;
 update public.zrh_subscription_requests set status='payment_submitted',payment_method_id=p_method_id,payment_method_name=v_method.name,payment_instructions=v_method.instructions,payment_reference=trim(p_reference),payment_note=p_note,payment_submitted_at=now() where id=p_request_id;
 insert into public.zrh_subscription_events(org_id,request_id,actor_id,event,details) values(v_req.org_id,p_request_id,auth.uid(),'payment_submitted',jsonb_build_object('reference',trim(p_reference)));
 return true;
end $$;

create or replace function public.zrh_subscription_owner_action(p_request_id uuid,p_action text,p_method_id uuid default null,p_owner_note text default null)
returns boolean language plpgsql security definer set search_path=public
as $$
declare v_req public.zrh_subscription_requests%rowtype; v_method public.zrh_subscription_payment_methods%rowtype; v_end timestamptz;
begin
 if not public.rg_is_platform_owner() then raise exception 'Action réservée au propriétaire de la plateforme'; end if;
 select * into v_req from public.zrh_subscription_requests where id=p_request_id for update;
 if not found then raise exception 'Demande introuvable'; end if;
 if p_action='send_instructions' then
   select * into v_method from public.zrh_subscription_payment_methods where id=p_method_id and active=true;
   if not found then raise exception 'Moyen de paiement requis'; end if;
   update public.zrh_subscription_requests set status='instructions_sent',payment_method_id=v_method.id,payment_method_name=v_method.name,payment_instructions=v_method.instructions,instructions_sent_at=now(),owner_note=p_owner_note where id=p_request_id;
 elsif p_action='approve' then
   update public.zrh_subscription_requests set status='approved',owner_note=p_owner_note,reviewed_at=now(),reviewed_by=auth.uid() where id=p_request_id;
   select current_period_end into v_end from public.zrh_subscriptions where org_id=v_req.org_id;
   insert into public.zrh_subscriptions(org_id,service_type,status,current_period_start,current_period_end,updated_by,updated_at)
   values(v_req.org_id,v_req.service_type,'active',now(),coalesce(greatest(v_end,now()),now())+(v_req.months||' months')::interval,auth.uid(),now())
   on conflict(org_id) do update set status='active',current_period_start=now(),current_period_end=greatest(coalesce(public.zrh_subscriptions.current_period_end,now()),now())+(v_req.months||' months')::interval,updated_by=auth.uid(),updated_at=now();
 elsif p_action='reject' then
   update public.zrh_subscription_requests set status='rejected',owner_note=p_owner_note,reviewed_at=now(),reviewed_by=auth.uid() where id=p_request_id;
 else raise exception 'Action inconnue'; end if;
 insert into public.zrh_subscription_events(org_id,request_id,actor_id,event,details) values(v_req.org_id,p_request_id,auth.uid(),'owner_'||p_action,jsonb_build_object('note',p_owner_note));
 return true;
end $$;

revoke all on function public.zrh_subscription_portal(uuid) from public;
revoke all on function public.zrh_subscription_request(uuid,integer) from public;
revoke all on function public.zrh_subscription_submit_payment(uuid,uuid,text,text) from public;
revoke all on function public.zrh_subscription_owner_action(uuid,text,uuid,text) from public;
grant execute on function public.zrh_subscription_portal(uuid) to authenticated;
grant execute on function public.zrh_subscription_request(uuid,integer) to authenticated;
grant execute on function public.zrh_subscription_submit_payment(uuid,uuid,text,text) to authenticated;
grant execute on function public.zrh_subscription_owner_action(uuid,text,uuid,text) to authenticated;
