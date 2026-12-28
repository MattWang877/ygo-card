// 文字辨識（Tesseract）與卡名、效果文比對
// 在 OCR 的每一行裡找最像的卡名（容許認錯幾個字）
const clean = t => norm(t).replace(/[『』「」【】\[\]()|]/g, '');
const nameKeys = {};
function matchNames(lines, list, en = false){
  // 整理過的卡名只算一次
  const keys = nameKeys[en] = nameKeys[en] || list.map(c => en ? latin(c[8]) : clean(c[1]));
  const texts = lines.map(en ? latin : clean).filter(t => t.length >= 3);
  const out = [];
  for (const [at, c] of list.entries()) {
    const name = keys[at], n = name.length;
    if (n < 3) continue;
    let best = 0;
    // 片假名雜訊很容易湊出相似字串，漢字多的卡名才放寬
    const kanji = (name.match(/[\u4e00-\u9fff]/g) || []).length;
    // 可以認錯的字數上限；短卡名容易被雜訊碰上，要完全一致
    const most = n < 5 ? 0 : n * (n < 6 ? (kanji ? 0.2 : 0) : kanji >= 3 ? 0.35 : en ? 0.2 : 0.25);
    for (const t of texts) {
      if (n - t.length > most) continue;
      let prev = new Array(t.length + 1).fill(0);
      for (let i = 1; i <= n; i++) {
        const cur = [i];
        for (let j = 1; j <= t.length; j++) cur[j] = Math.min(prev[j - 1] + (name[i - 1] === t[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1);
        prev = cur;
      }
      const d = Math.min(...prev);
      // 不到 5 個字的，還要整行幾乎只有它
      if (d <= most && (n >= 5 || t.length <= n + 1)) best = Math.max(best, n - 2 * d);
    }
    if (best) out.push([best, c]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.filter(x => x[0] >= out[0][0] - 1).slice(0, 5).map(x => x[1]);
}

const workers = {};
// key 讓同一種語言可以有不同用途的 worker（英文：讀密碼只認數字，讀文字不限）
function getWorker(lang, params, key = lang){
  if (!workers[key]) {
    workers[key] = Tesseract.createWorker(lang).then(async w => { await w.setParameters(params); return w; });
    workers[key].catch(() => { delete workers[key]; });
  }
  return workers[key];
}
const textWorker = en => en ? getWorker('eng', {tessedit_pageseg_mode:'7'}, 'engText') : getWorker('jpn', {tessedit_pageseg_mode:'7'});

// 同一塊用三種大小各讀一次，框得鬆也比較容易讀到
const sizes = (card, spot) => [140, 80, 220].map(t => {
  const [x, y, w, h] = place(card, spot);
  return crop(card, x, y, w, h, Math.min(6, t / h, 2400 / w));
});

// 讀左下角的密碼。light 找淺色字，soft 保留灰階筆畫，tall 是放大後的高度
async function readCode(card, stop, { light = false, soft = true, tall = 100 }){
  const [x, y, w, h] = place(card, CODE_SPOT);
  const pic = pickDigits(crop(card, x, y, w, h, Math.min(6, tall / h)), light, soft);
  if (!pic) return [];
  const num = await getWorker('eng', {tessedit_char_whitelist:'0123456789 ', tessedit_pageseg_mode:'7'});
  if (stop()) return [];
  const digits = (await num.recognize(pic)).data.text.replace(/\D/g, '');
  // 可能多讀到雜字：每一段 8 位數都拿去比對
  for (let i = 0; i + 8 <= digits.length && digits.length <= 12; i++) {
    const hit = cards.filter(c => c[0] === Number(digits.slice(i, i + 8)));
    if (hit.length) return hit;
  }
  return [];
}

// 日文辨識讀到英文卡會讀出英文字母，所以讀一次就能分辨語言
const count = (t, re) => (t.match(re) || []).length;
const kana = t => count(t, /[ぁ-んァ-ヶ一-龠々]/g), abc = t => count(t, /[a-z]/gi);

async function readName(card, spot, stop, english){
  const pics = sizes(card, spot);
  const read = async en => {
    const reader = await textWorker(en), lines = [];
    for (const pic of pics) for (const v of [pic, invert(pic)]) {
      if (stop()) return [];
      lines.push(...(await reader.recognize(v)).data.text.split('\n'));
    }
    return lines;
  };
  if (!english) {
    const lines = await read(false), hit = matchNames(lines, cards);
    if (hit.length || !lines.some(t => abc(t) >= 5 && abc(t) > 2 * kana(t))) return hit;
  }
  return matchNames(await read(true), cards, true);
}

// 閃卡的卡名會反光，效果欄比較好讀：用日文效果文比對
let texts;
function loadTexts(){
  texts = texts || fetch('data/jptext.json').then(r => { if (!r.ok) throw new Error('效果文下載失敗'); return r.json(); })
    .then(list => list.map(t => letters(t)));
  texts.catch(() => { texts = null; });
  return texts;
}
const letters = t => norm(t).replace(/[^ぁ-んァ-ヶ一-龠々a-z0-9]/g, '');

async function matchText(raw){
  const q = letters(raw);
  if (q.length < 25) return [];
  // 英文卡會被日文辨識讀成亂碼，偶爾碰巧像某張卡：要以日文字為主才比對
  if (q.replace(/[a-z0-9]/g, '').length < q.length / 2) return [];
  cards = cards || await loading;
  const all = await loadTexts();
  const grams = [...new Set(Array.from({ length: q.length - 1 }, (_, i) => q.slice(i, i + 2)))];
  const has = all.map(t => grams.filter(g => t.includes(g)));
  const df = new Map();
  for (const list of has) for (const g of list) df.set(g, (df.get(g) || 0) + 1);
  const idf = g => Math.log(all.length / df.get(g));
  const total = [...df.keys()].reduce((v, g) => v + idf(g), 0);
  const scored = all.map((t, i) => [
    has[i].reduce((v, g) => v + idf(g), 0) / total * (.7 + .3 * Math.min(q.length, t.length) / Math.max(q.length, t.length)),
    cards[i]
  ]).sort((a, b) => b[0] - a[0]);
  const best = scored[0][0];
  if (best < .45) return [];
  const hit = scored.filter(x => x[0] >= best - .05).map(x => x[1]);
  const uniq = [...new Map(hit.map(c => [c[2] + c[3], c])).values()];
  return uniq.length <= 3 ? uniq : [];
}

// 英文效果文：比對單字與相鄰兩字的組合，越少見的字詞分數越高
let enIndex;
function loadEnglish(){
  enIndex = enIndex || getJson('data/entext.json').then(async list => {
    const df = new Map(), docs = [];
    for (const t of list) {
      const d = new Set(tokens(t));
      for (const w of d) df.set(w, (df.get(w) || 0) + 1);
      // 分段整理，畫面才不會卡住
      if (docs.push(d) % 400 === 0) await new Promise(ok => setTimeout(ok));
    }
    return { docs, df };
  });
  enIndex.catch(() => { enIndex = null; });
  return enIndex;
}
function tokens(t){
  // 舊卡印 Graveyard，新卡印 GY
  const words = String(t).toLowerCase().replace(/graveyard/g, 'gy').match(/[a-z]{2,}/g) || [];
  return [...words, ...words.slice(1).map((w, i) => words[i] + ' ' + w)];
}
async function matchEnglish(raw){
  cards = cards || await loading;
  const { docs, df } = await loadEnglish();
  const idf = w => Math.log(docs.length / df.get(w));
  const q = [...new Set(tokens(raw))], known = q.filter(w => df.has(w));
  // 認得的常見英文字太少，多半是雜訊
  if (known.filter(w => w.length >= 3 && !w.includes(' ') && df.get(w) >= 20).length < 6) return [];
  const total = known.reduce((v, w) => v + idf(w), 0);
  const scored = docs.map((d, i) => {
    let v = 0;
    for (const w of known) if (d.has(w)) v += idf(w);
    return [v / total * (.7 + .3 * Math.min(q.length, d.size) / Math.max(q.length, d.size)), cards[i]];
  }).sort((a, b) => b[0] - a[0]);
  const best = scored[0][0];
  if (best < .45) return [];
  const uniq = [...new Map(scored.filter(x => x[0] >= best - .05).map(x => [x[1][2] + x[1][3], x[1]])).values()];
  return uniq.length <= 3 ? uniq : [];
}

// 讀一塊多行文字；psm 6 是整塊文字，3 是整張照片自動分段
async function readText(src, x, y, w, h, width, psm, en = false){
  const reader = await textWorker(en);
  await reader.setParameters({ tessedit_pageseg_mode: psm });
  const text = (await reader.recognize(crop(src, x, y, w, h, width / w))).data.text;
  await reader.setParameters({ tessedit_pageseg_mode: '7' });
  return text;
}
