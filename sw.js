// 有網路用最新版，沒網路用快取
// no-cache：每次都向伺服器確認有沒有新版（沒變就不重新下載），否則更新後要等 10 分鐘才看得到
const C='ygo-v6',FILES=['./','index.html','manifest.webmanifest','css/style.css',
  'js/common.js','js/cards.js','js/detect.js','js/ocr.js','js/camera.js','js/main.js',
  'data/cards.json','data/jptext.json','data/enname.json','data/entext.json'];
// 網頁和這裡同時抓同一個大檔案時偶爾會衝突失敗，所以每個檔案最多試 4 次，最後一次完全重抓
async function save(cache,f){
  for(let n=1;;n++)try{
    const r=await fetch(new Request(f,{cache:n<4?'no-cache':'reload'}));
    if(!r.ok)throw new Error(f+' '+r.status);
    return await cache.put(f,r);
  }catch(err){if(n===4)throw err;await new Promise(ok=>setTimeout(ok,n*500));}
}
// 新版下載完就立刻接手，不等舊分頁全部關掉
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>Promise.all(FILES.map(f=>save(c,f)))).then(()=>self.skipWaiting())));
// 換版本時刪掉舊快取
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const old=(await caches.keys()).filter(k=>k.startsWith('ygo-')&&k!==C);
  await Promise.all(old.map(k=>caches.delete(k)));
  await self.clients.claim();
  // v5 以前的網頁不會自己更新，由這裡幫忙重新整理一次；之後的版本由 main.js 處理
  if(old.some(k=>/^ygo-v[1-5]$/.test(k)))for(const c of await self.clients.matchAll({type:'window'}))c.navigate(c.url).catch(()=>{});
})()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
e.respondWith(fetch(e.request,{cache:'no-cache'}).catch(()=>fetch(e.request)).then(r=>{if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.match(e.request)));});
