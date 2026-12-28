// 有網路用最新版，沒網路用快取
// no-cache：每次都向伺服器確認有沒有新版（沒變就不重新下載），否則更新後要等 10 分鐘才看得到
const C='ygo-v5',FILES=['./','index.html','manifest.webmanifest','css/style.css',
  'js/common.js','js/cards.js','js/detect.js','js/ocr.js','js/camera.js','js/main.js',
  'data/cards.json','data/jptext.json','data/enname.json','data/entext.json'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'no-cache'}))))));
// 換版本時刪掉舊快取
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('ygo-')&&k!==C).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.match(e.request)));});
