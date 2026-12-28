// 文字辨識（Tesseract）與卡名、效果文比對
// 在 OCR 的每一行裡找最像的卡名（容許認錯幾個字）
const clean = t => norm(t).replace(/[『』「」【】\[\]()|]/g, '');
function matchNames(lines, list){
  const texts = lines.map(clean).filter(t => t.length >= 3);
  const out = [];
  for (const c of list) {
    const name = clean(c[1]), n = name.length;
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
      if (n < 5 ? d === 0 && t.length <= n + 1 : d / n <= (n < 6 ? (kanji ? 0.2 : 0) : kanji >= 3 ? 0.35 : 0.25)) best = Math.max(best, n - 2 * d);
    }
    if (best) out.push([best, c]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.filter(x => x[0] >= out[0][0] - 1).slice(0, 5).map(x => x[1]);
}

const workers = {};
function getWorker(lang, params){
  if (!workers[lang]) {
    workers[lang] = Tesseract.createWorker(lang).then(async w => { await w.setParameters(params); return w; });
    workers[lang].catch(() => { delete workers[lang]; });
  }
  return workers[lang];
}

async function recognize(x, y, w, h, run, src = bmp){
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
  if (!hit.length && run === latest) {
    const jp = await getWorker('jpn', {tessedit_pageseg_mode:'7'});
    const lines = [];
    for (const pic of pics) for (const v of [pic, invert(pic)]) lines.push(...(await jp.recognize(v)).data.text.split('\n'));
    hit = matchNames(lines, cards);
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

// 讀一塊多行文字；psm 6 是整塊文字，3 是整張照片自動分段
async function readText(src, x, y, w, h, width, psm){
  const jp = await getWorker('jpn', {});
  await jp.setParameters({ tessedit_pageseg_mode: psm });
  const text = (await jp.recognize(crop(src, x, y, w, h, width / w))).data.text;
  await jp.setParameters({ tessedit_pageseg_mode: '7' });
  return matchText(text);
}
