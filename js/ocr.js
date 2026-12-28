// 文字辨識（Tesseract）與卡名、效果文比對
// 在 OCR 的每一行裡找最像的卡名（容許認錯幾個字）
const clean = t => norm(t).replace(/[『』「」【】\[\]()|]/g, '');
function matchNames(lines, list, en){
  const texts = lines.map(en ? latin : clean).filter(t => t.length >= 3);
  const out = [];
  for (const c of list) {
    const name = en ? latin(c[8]) : clean(c[1]), n = name.length;
    if (n < 3) continue;
    let best = 0;
    // 片假名雜訊很容易湊出相似字串，漢字多的卡名才放寬
    const kanji = (name.match(/[\u4e00-\u9fff]/g) || []).length;
    for (const t of texts) {
      let prev = new Array(t.length + 1).fill(0);
      for (let i = 1; i <= n; i++) {
        const cur = [i];
        for (let j = 1; j <= t.length; j++) cur[j] = Math.min(prev[j - 1] + (name[i - 1] === t[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1);
        prev = cur;
      }
      const d = Math.min(...prev);
      // 短卡名容易被雜訊碰上：要完全一致，3 個字的還要整行幾乎只有它
      if (n < 5 ? d === 0 && t.length <= n + 1 : d / n <= (n < 6 ? (kanji ? 0.2 : 0) : kanji >= 3 ? 0.35 : en ? 0.2 : 0.25)) best = Math.max(best, n - 2 * d);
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

async function recognize(x, y, w, h, run, src = bmp, langs = [false]){
  cards = cards || await loading;
  // 同一塊用三種大小各讀一次，框得鬆也比較容易讀到
  const pics = [140, 80, 220].map(t => crop(src, x, y, w, h, Math.min(6, t / h, 2400 / w)));
  const num = await getWorker('eng', {tessedit_char_whitelist:'0123456789 ', tessedit_pageseg_mode:'7'});
  let hit = [];
  for (const pic of pics) {
    const digits = (await num.recognize(pic)).data.text.replace(/\D/g, '');
    // 可能多讀到雜字：每一段 8 位數都拿去比對
    for (let i = 0; !hit.length && i + 8 <= digits.length && digits.length <= 12; i++) hit = cards.filter(c => c[0] === Number(digits.slice(i, i + 8)));
    if (hit.length || run !== latest) break;
  }
  // langs：卡名要用哪些語言讀，false 是日文、true 是英文
  for (const en of langs) {
    if (hit.length || run !== latest) break;
    const reader = await textWorker(en);
    const lines = [];
    for (const pic of pics) for (const v of [pic, invert(pic)]) lines.push(...(await reader.recognize(v)).data.text.split('\n'));
    hit = matchNames(lines, cards, en);
  }
  return hit;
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
  enIndex = enIndex || getJson('data/entext.json').then(list => {
    const df = new Map();
    const docs = list.map(t => new Set(tokens(t)));
    for (const d of docs) for (const w of d) df.set(w, (df.get(w) || 0) + 1);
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
  // 讀到夠多常見的英文字，就當作是英文卡
  const sure = known.filter(w => w.length >= 3 && !w.includes(' ') && df.get(w) >= 20).length >= 6;
  if (!sure) return { hit: [], sure };
  const total = known.reduce((v, w) => v + idf(w), 0);
  const scored = docs.map((d, i) => {
    let v = 0;
    for (const w of known) if (d.has(w)) v += idf(w);
    return [v / total * (.7 + .3 * Math.min(q.length, d.size) / Math.max(q.length, d.size)), cards[i]];
  }).sort((a, b) => b[0] - a[0]);
  const best = scored[0][0];
  if (best < .45) return { hit: [], sure };
  const uniq = [...new Map(scored.filter(x => x[0] >= best - .05).map(x => [x[1][2] + x[1][3], x[1]])).values()];
  return { hit: uniq.length <= 3 ? uniq : [], sure };
}

// 讀一塊多行文字，回傳找到的卡與「確定是這種語言」；psm 6 是整塊文字，3 是整張照片自動分段
async function readText(src, x, y, w, h, width, psm, en = false){
  const reader = await textWorker(en);
  await reader.setParameters({ tessedit_pageseg_mode: psm });
  const text = (await reader.recognize(crop(src, x, y, w, h, width / w))).data.text;
  await reader.setParameters({ tessedit_pageseg_mode: '7' });
  return en ? matchEnglish(text) : { hit: await matchText(text), sure: (text.match(/[ぁ-ん]/g) || []).length >= 15 };
}
