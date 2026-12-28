const CACHE='billiards-v16';
const FILES=['./','index.html','manifest.webmanifest','favicon.png','apple-touch-icon.png','icon-192.png','icon-512.png','icon-maskable-192.png','icon-maskable-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('billiards-')&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
// take the newest files when online; fall back to the cache offline
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    try{
      const r=await fetch(e.request,{cache:'no-cache'});
      if(r.ok||r.type==='opaque')c.put(e.request,r.clone());
      return r;
    }catch(err){
      const hit=await c.match(e.request,{ignoreSearch:true});
      if(hit)return hit;
      throw err;
    }
  }));
});
