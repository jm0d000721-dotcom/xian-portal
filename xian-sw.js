const CACHE='xian-portal-public-v1'
const files=['/','/home/home.css','/home/home.js','/home/icon.png','/home/small.png','/home/portrait.png','/home/app.webmanifest']
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(files)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||u.origin!==self.location.origin||u.search||!files.includes(u.pathname))return
 e.respondWith(fetch(e.request).then(r=>{
 if(r.ok&&!r.redirected){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{})}
 return r
 }).catch(()=>caches.match(e.request)))
})
