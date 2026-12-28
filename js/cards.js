// 查詢卡片與顯示結果
// 欄位：[密碼, 日文名, 中文名, 效果, 類型, 攻, 守, 等級]
async function search(q){
  const run = ++latest;
  $('results').replaceChildren();
  say('查詢中…');
  try { cards = cards || await loading; } catch (err) { return say('卡片資料載入失敗，請重新整理。'); }
  if (run !== latest) return;
  const n = norm(q);
  let hit = /^\d{8}$/.test(q) ? cards.filter(c => c[0] === Number(q)) : cards.filter(c => norm(c[1]) === n || norm(c[2]) === n);
  if (!hit.length && n.length >= 2) hit = cards.filter(c => norm(c[1]).includes(n) || norm(c[2]).includes(n));
  hit = [...new Map(hit.map(c => [c[2] + c[3], c])).values()];
  say(!hit.length ? '查不到「' + q + '」。' : hit.length > 1 ? '找到 ' + hit.length + ' 張相近的卡，請對照卡名。' : '');
  $('results').replaceChildren(...hit.slice(0, 10).map(cardBox));
}

function cardBox(c){
    const box = el('div', '', 'card');
    const img = el('img', '', 'pic');
    img.src = 'https://cdn.233.momobako.com/ygopro/pics/' + c[0] + '.jpg';
    img.alt = c[2] + ' 卡圖';
    img.loading = 'lazy';
    img.onerror = () => img.replaceWith(el('div', '（這張卡沒有圖片）', 'sub'));
    box.append(el('h2', c[2]), el('div', c[1], 'sub'), img, el('pre', c[3]));
    return box;
}

function showCards(hit, note){
  say(note);
  $('results').replaceChildren(...hit.map(cardBox));
}

const found = hit => showCards(hit, hit.length > 1 ? '可能是下面其中一張，請用卡圖核對。' : '請用卡圖核對。');
