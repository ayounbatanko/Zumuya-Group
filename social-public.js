(()=>{'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cfg=window.ZUMAYA_CONFIG||{};
const roots=[...document.querySelectorAll('[data-social-public]')];
if(!roots.length||!cfg.SUPABASE_URL||!cfg.SUPABASE_ANON_KEY)return;
const headers={apikey:cfg.SUPABASE_ANON_KEY,Authorization:'Bearer '+cfg.SUPABASE_ANON_KEY};
async function get(path){const r=await fetch(cfg.SUPABASE_URL+'/rest/v1/'+path,{headers});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function postCard(p,profiles){
 const profile=profiles[p.user_id]||{},name=profile.display_name||'Membre ZUMAYA';
 const media=Array.isArray(p.media_urls)?p.media_urls:[];
 const mediaHtml=media.map(m=>m&&m.url?(m.type==='video'?'<div class="social-public-video"><video controls playsinline preload="metadata" src="'+esc(m.url)+'"></video></div>':'<img class="social-public-image" loading="lazy" src="'+esc(m.url)+'" alt="Photo publiée">'):'').join('');
 const avatar=profile.avatar_url?'<img src="'+esc(profile.avatar_url)+'" alt="">':esc(name.slice(0,1).toUpperCase());
 return '<article class="social-public-card"><header class="social-public-author"><span class="social-public-avatar">'+avatar+'</span><span><b>'+esc(name)+'</b><small>'+new Date(p.created_at).toLocaleString('fr-FR')+' · Public</small></span></header>'+(p.body?'<p class="social-public-text">'+esc(p.body).replace(/\n/g,'<br>')+'</p>':'')+(mediaHtml?'<div class="social-public-media">'+mediaHtml+'</div>':'')+(p.product_url?'<p class="social-public-product"><b>'+esc(p.product_title||'Produit à découvrir')+'</b> · <a href="'+esc(p.product_url)+'" target="_blank" rel="noopener noreferrer">Voir le produit</a></p>':'')+'</article>';
}
async function load(){
 try{
  const posts=await get('zg_social_posts?select=id,user_id,body,media_urls,created_at,product_url,product_title&visibility=eq.public&order=created_at.desc&limit=12');
  const ids=[...new Set(posts.map(p=>p.user_id))];
  let profiles={};
  if(ids.length){const inList='('+ids.join(',')+')';const data=await get('zg_social_profiles?select=user_id,display_name,avatar_url&user_id=in.'+encodeURIComponent(inList));profiles=Object.fromEntries(data.map(p=>[p.user_id,p]));}
  const html=posts.length?posts.map(p=>postCard(p,profiles)).join(''):'<div class="social-public-empty">Aucune publication publique pour le moment. Soyez parmi les premiers à partager une actualité.</div>';
  roots.forEach(root=>root.innerHTML=html);
 }catch(e){roots.forEach(root=>root.innerHTML='<div class="social-public-empty">Les publications publiques ne peuvent pas être chargées pour le moment. Réessayez dans quelques instants.</div>');console.error('ZUMAYA social public feed:',e)}
}
load();
})();