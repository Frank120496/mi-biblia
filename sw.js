// Guarda la app completa en el teléfono para que funcione sin internet.
const CACHE="mibiblia-397a99531c";
const FILES=["./", "index.html", "manifest.webmanifest", "data/biblia.json", "data/referencias.json", "icons/icon-192.png", "icons/icon-512.png", "importar.js", "lib/pdf.min.js", "lib/pdf.worker.min.js", "fonts/figtree-latin-400-normal.woff2", "fonts/figtree-latin-500-normal.woff2", "fonts/figtree-latin-600-normal.woff2", "fonts/figtree-latin-700-normal.woff2", "fonts/literata-latin-400-italic.woff2", "fonts/literata-latin-400-normal.woff2", "fonts/literata-latin-600-normal.woff2"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>Promise.all(FILES.map(f=>fetch(new Request(f,{cache:"reload"})).then(r=>{if(!r.ok)throw new Error(f);return c.put(f,r)})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.origin!==location.origin) return;
  const page=e.request.mode==="navigate"||u.pathname.endsWith("/")||u.pathname.endsWith("index.html");
  if(page){
    // La pantalla principal: primero intenta la versión nueva; sin internet usa la guardada.
    e.respondWith(Promise.race([fetch(e.request,{cache:"no-store"}),new Promise((_,rej)=>setTimeout(rej,3500))])
      .then(res=>{if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put("index.html",cp))}return res})
      .catch(()=>caches.match("index.html")));
    return;
  }
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{
    if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(e.request,cp))} return res;
  })));
});
