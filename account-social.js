(()=>{'use strict';
const root=document.getElementById('accountSocialPosts');
const C=window.ZUMAYA_CONFIG||{};
if(!root||!window.supabase||!C.SUPABASE_URL||!C.SUPABASE_ANON_KEY)return;
const sb=window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function card(p,profile){
 const name=profile?.display_name||'Vous';
 const avatar=profile?.avatar_url?'<img src="'+esc(profile.avatar_url)+'" alt="">':esc(name.slice(0,1).toUpperCase());
 const media=Array.isArray(p.media_urls)?p.media_urls:[];
 const mediaHtml=media.map(m=>m?.url?(m.type==='video'?'<video controls playsinline preload="metadata" src="'+esc(m.url)+'"></video>':'<img loading="lazy" src="'+esc(m.url)+'" alt="Photo publiée">'):'').join('');
 const visibility=p.visibility==='public'?'Public':p.visibility==='followers'?'Abonnés':'Privé';
 return '<article class="account-social-card"><div class="account-social-author"><span class="account-social-avatar">'+avatar+'</span><span><b>'+esc(name)+'</b><small>'+new Date(p.created_at).toLocaleString('fr-FR')+' · '+visibility+'</small></span></div>'+(p.body?'<p class="account-social-text">'+esc(p.body).replace(/\n/g,'<br>')+'</p>':'')+(mediaHtml?'<div class="account-social-media">'+mediaHtml+'</div>':'')+(p.product_url?'<p><b>'+esc(p.product_title||'Produit')+'</b> · <a href="'+esc(p.product_url)+'" target="_blank" rel="noopener noreferrer">Voir le produit</a></p>':'')+'</article>';
}
async function load(){
 try{
  const {data:{user},error:authError}=await sb.auth.getUser();
  if(authError||!user){root.innerHTML='<div class="account-social-empty">Connectez-vous pour consulter vos publications personnelles.</div>';return}
  const [{data:posts,error},{data:profile}]=await Promise.all([
   sb.from('zg_social_posts').select('id,user_id,body,media_urls,visibility,created_at,product_url,product_title').eq('user_id',user.id).order('created_at',{ascending:false}).limit(30),
   sb.from('zg_social_profiles').select('display_name,avatar_url').eq('user_id',user.id).maybeSingle()
  ]);
  if(error)throw error;
  root.innerHTML=posts?.length?posts.map(p=>card(p,profile)).join(''):'<div class="account-social-empty">Vous n’avez pas encore publié. <a href="reseau-social.html">Créer votre première publication →</a></div>';
 }catch(e){console.error('ZUMAYA compte social:',e);root.innerHTML='<div class="account-social-empty">Impossible de charger vos publications : '+esc(e.message||'erreur de connexion')+'</div>'}
}
load();
})();