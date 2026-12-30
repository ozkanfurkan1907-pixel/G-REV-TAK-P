'use strict';
const VERSION='3.0.0';
const SCOPE=new URL(self.registration.scope);
const PREFIX='ortak-gorevler-'+encodeURIComponent(self.registration.scope)+'-';
const CACHE=PREFIX+'v'+VERSION;
const CORE=new URL('./index.html',SCOPE).href;
const OPTIONAL=['manifest.webmanifest','icon-192.png','icon-512.png'].map(x=>new URL(x,SCOPE).href);
const FirebaseSDK=['https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js','https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js'];
async function network(request,ms=6500){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms);
 try{return await fetch(request,{signal:controller.signal})}finally{clearTimeout(timer)}
}
async function fetchCache(cache,url){const res=await network(new Request(url,{cache:'reload'}));if(!res.ok)throw Error('Dosya bulunamadı: '+url);await cache.put(url,res)}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 // Only the self-contained HTML is critical. Missing icons or manifest do not block offline operation.
 await fetchCache(cache,CORE);
 await Promise.allSettled(OPTIONAL.map(url=>fetchCache(cache,url)));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('message',event=>{
 if(event.data?.type!=='OG_CACHE_STATUS'||!event.ports?.[0])return;
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE),core=!!(await cache.match(CORE)),missing=[];
  for(const url of OPTIONAL)if(!await cache.match(url))missing.push(new URL(url).pathname.split('/').pop());
  event.ports[0].postMessage({type:'OG_CACHE_STATUS',version:VERSION,core,missing})
 })());
});
self.addEventListener('fetch',event=>{
 const req=event.request;if(req.method!=='GET')return;
 const url=new URL(req.url);
 // Only cache public SDK scripts, never Firestore requests or auth responses.
 if(FirebaseSDK.includes(url.href)){
  event.respondWith((async()=>{const cache=await caches.open(CACHE),hit=await cache.match(req);if(hit)return hit;const res=await network(req,12000);if(res.ok||res.type==='opaque')await cache.put(req,res.clone());return res})());return;
 }
 if(url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname))return;
 if(req.mode==='navigate'){
  // Network-first for updates; an unavailable network, 404 or server error cannot erase the cached app.
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   try{const res=await network(req,3500);if(res.ok){if(url.pathname===SCOPE.pathname||url.pathname===new URL(CORE).pathname)await cache.put(CORE,res.clone());return res}
    const saved=await cache.match(CORE);return saved||res;
   }catch{const saved=await cache.match(CORE);return saved||new Response('Ortak Görevler henüz önbelleğe alınmadı. İnternete bağlanıp tekrar açın.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})}
  })());return;
 }
 if(!OPTIONAL.includes(url.href)&&url.href!==CORE)return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE);try{const res=await network(req);if(res.ok){await cache.put(req,res.clone());return res}return await cache.match(req)||res}catch{return await cache.match(req)||Response.error()}})());
});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});const existing=all.find(c=>c.url.startsWith(self.registration.scope));if(existing)return existing.focus();return self.clients.openWindow('./')})())});
