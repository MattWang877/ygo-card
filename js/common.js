// 共用小工具與卡片資料下載
const $ = id => document.getElementById(id);
const say = msg => { $('status').textContent = msg; };
const norm = t => String(t || '').normalize('NFKC').replace(/[\s・･·\-‐―—]/g, '').toLowerCase();
let latest = 0, cards;
const loading = fetch('data/cards.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
loading.catch(() => {});

function el(tag, text, cls){
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
