/* ZUMUYA GROUP — session explicite et déconnexion après 30 min d'inactivité.
   La session reste disponible pendant la navigation dans l'onglet courant.
   À la prochaine ouverture du navigateur, une nouvelle connexion est demandée. */
(()=>{'use strict';
const OK='zumuya_explicit_session',LAST='zumuya_last_activity',LIMIT=30*60*1000;
const authKeys=()=>{const a=[];try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(/^sb-.*-auth-token$/.test(k))a.push(k)}}catch(e){}return a};
const clear=()=>{authKeys().forEach(k=>{try{localStorage.removeItem(k)}catch(e){}});try{sessionStorage.removeItem(OK);sessionStorage.removeItem(LAST);sessionStorage.removeItem('zumuya_redirected');sessionStorage.removeItem('zmy_portal')}catch(e){}};
let active=false;
try{active=sessionStorage.getItem(OK)==='1'}catch(e){}
if(!active){clear();return}
const read=()=>{try{return +(sessionStorage.getItem(LAST)||0)}catch(e){return 0}};
const stamp=()=>{try{sessionStorage.setItem(LAST,String(Date.now()))}catch(e){}};
let ended=false;
function expire(){if(ended)return;ended=true;clear();if(!/\/compte\.html$/i.test(location.pathname)){location.replace('compte.html?expired=1')}else{window.dispatchEvent(new CustomEvent('zumuya:session-expired'))}}
if(!read())stamp();
function check(){if(Date.now()-read()>=LIMIT)expire()}
['pointerdown','keydown','touchstart','scroll','click'].forEach(ev=>addEventListener(ev,()=>{if(!ended){check();if(!ended)stamp()}},{passive:true}));
addEventListener('focus',check);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
setInterval(check,15000);
addEventListener('storage',e=>{if(e.key&&/^sb-.*-auth-token$/.test(e.key)&&!e.newValue)expire()});
})();