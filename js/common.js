// 共用小工具與卡片資料下載
const $ = id => document.getElementById(id);
const say = msg => { $('status').textContent = msg; };
const norm = t => String(t || '').normalize('NFKC').replace(/[\s・･·\-‐―—]/g, '').toLowerCase();
// 英文比對用：去掉重音符號、空格與標點
const latin = t => String(t || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
let latest = 0, cards;
// 下載資料；網路不穩時自動重試，最多 4 次
async function getJson(url){
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (err) {
      if (n === 4) throw err;
      await new Promise(ok => setTimeout(ok, n * 500));
    }
  }
}
// 英文卡名補在每筆的第 9 欄；英文檔下載失敗時，中日文功能照常
const loading = Promise.all([getJson('data/cards.json'), getJson('data/enname.json').catch(() => [])])
  .then(([list, en]) => { list.forEach((c, i) => { c[8] = en[i] || ''; }); return list; });
loading.catch(() => {});

function el(tag, text, cls){
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
