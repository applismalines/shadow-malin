// Service worker de Shadow Malin – Badminton : l'appli marche hors ligne dès le premier lancement,
// et envoie le bilan hebdomadaire en arrière-plan (appli installée, notifications activées).
// Le numéro de CACHE est écrit par build.ps1 à partir de versions.json (numeroCache) :
// À CHAQUE MISE EN LIGNE, augmenter numeroCache puis relancer build.ps1.
// Le domaine applismalines.github.io est partagé avec les autres applis :
// on ne supprime que nos propres anciens caches (même préfixe), jamais ceux d'une autre appli,
// ni le cache "shadow-data" (données du bilan hebdo partagées avec la page).
const CACHE='shadow-malin-v2';
const SHELL=['./','./index.html','./manifest.webmanifest','./confidentialite.html',
  './icon-192.png','./icon-512.png','./icon-maskable-512.png','./icon-monochrome-512.png',
  './polices/barlow-400.woff2','./polices/barlow-500.woff2','./polices/barlow-600.woff2',
  './polices/barlow-condensed-600.woff2','./polices/barlow-condensed-800.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k.startsWith(CACHE.replace(/\d+$/,''))).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  if(new URL(req.url).origin!==location.origin)return;
  // Réseau d'abord pour recevoir les mises à jour, cache si hors ligne.
  // ignoreSearch : le lien ?code=AMI-XXXXX s'ouvre aussi hors ligne.
  e.respondWith(fetch(req).then(r=>{if(r.ok){const cp=r.clone();caches.open(CACHE).then(c=>c.put(req,cp))}return r})
    .catch(()=>caches.match(req,{ignoreSearch:true}).then(r=>r||caches.match('./index.html'))));
});

// ===== Bilan hebdomadaire (mêmes calculs et mêmes textes que la page) =====
const dayOf=ts=>{const d=new Date(ts);d.setHours(0,0,0,0);return d.getTime()};
const fmtDur=sec=>{const m=Math.round(sec/60);if(sec>0&&m===0)return Math.round(sec)+' s';return m<60?m+' min':Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')};
const jours=n=>n+(n>1?' jours':' jour');
function stats(h){
  const now=Date.now();
  const week=h.filter(x=>now-x.d<7*864e5).reduce((a,x)=>a+(x.secs||0),0);
  const days=new Set(h.map(x=>dayOf(x.d)));
  let streak=0,d0=dayOf(now);if(!days.has(d0))d0-=864e5;
  while(days.has(d0)){streak++;d0-=864e5}
  return {week,streak};
}
function phrase(st){
  if(st.week===0)return "Une petite séance cette semaine ? 10 minutes suffisent pour relancer la machine.";
  if(st.streak>=7)return jours(st.streak)+" d'affilée : tes appuis te disent merci, continue !";
  if(st.streak>=3)return "Belle régularité, ne casse pas la série !";
  if(st.week>=1800)return "Grosse semaine de travail, ça va se voir sur le terrain.";
  return "Chaque séance compte. On remet ça cette semaine ?";
}
async function weekly(){
  const c=await caches.open('shadow-data');
  const r=await c.match('summary');if(!r)return;
  const data=await r.json();if(!data.enabled)return;
  const l=await c.match('last');const last=l?+(await l.text()):0;
  if(!last){await c.put('last',new Response(String(Date.now())));return}
  if(Date.now()-last<7*864e5)return;
  const st=stats(data.sessions||[]);
  await self.registration.showNotification('Ton shadow de la semaine',{
    body:fmtDur(st.week)+' de shadow sur 7 jours · série de '+jours(st.streak)+'. '+phrase(st),
    icon:'icon-192.png',badge:'icon-monochrome-512.png',tag:'shadow-weekly'});
  await c.put('last',new Response(String(Date.now())));
}
self.addEventListener('periodicsync',e=>{if(e.tag==='shadow-weekly')e.waitUntil(weekly().catch(()=>{}))});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(ws=>{
    for(const w of ws){if('focus' in w)return w.focus()}
    return self.clients.openWindow('./');
  }));
});
