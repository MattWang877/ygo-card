// 查詢卡片與顯示結果
// 欄位：[密碼, 日文名, 中文名, 效果, 類型, 攻, 守, 等級, 英文名]
async function search(q){
  const run = ++latest;
  $('results').replaceChildren();
  say('查詢中…');
  try { cards = cards || await loading; } catch (err) { return say('卡片資料載入失敗，請重新整理。'); }
  if (run !== latest) return;
  const n = norm(q);
  const e = /[a-z]/i.test(q) ? latin(q) : '';
  let hit = /^\d{8}$/.test(q) ? cards.filter(c => c[0] === Number(q)) : cards.filter(c => norm(c[1]) === n || norm(c[2]) === n || (e && latin(c[8]) === e));
  if (!hit.length && n.length >= 2) hit = cards.filter(c => norm(c[1]).includes(n) || norm(c[2]).includes(n) || (e.length >= 3 && latin(c[8]).includes(e)));
  hit = [...new Map(hit.map(c => [c[2] + c[3], c])).values()];
  say(!hit.length ? '查不到「' + q + '」。' : hit.length > 1 ? '找到 ' + hit.length + ' 張相近的卡，請對照卡名。' : '');
  $('results').replaceChildren(...hit.slice(0, 10).map(cardBox));
}

// 卡圖來自外部圖庫，要等一兩秒：先佔好位置並顯示載入中，失敗就自動重試，再不行可以點一下重來
function cardPic(c){
  const box = el('div', '', 'pic'), note = el('span', '卡圖載入中…', 'sub');
  const load = tries => {
    const img = el('img');
    img.alt = c[2] + ' 卡圖';
    img.onload = () => { box.onclick = null; box.replaceChildren(img); };
    img.onerror = () => {
      if (tries > 1) return setTimeout(() => load(tries - 1), 1000);
      note.textContent = '卡圖載入失敗，點這裡重試';
      box.onclick = () => { box.onclick = null; note.textContent = '卡圖載入中…'; load(3); };
    };
    img.src = 'https://cdn.233.momobako.com/ygopro/pics/' + c[0] + '.jpg';
  };
  box.append(note);
  load(3);
  return box;
}

function cardBox(c){
    const box = el('div', '', 'card');
    box.append(el('h2', c[2]), el('div', c[1], 'sub'), ...(c[8] ? [el('div', c[8], 'sub')] : []), cardPic(c), el('pre', c[3]));
    return box;
}

function showCards(hit, note){
  say(note);
  $('results').replaceChildren(...hit.map(cardBox));
}

const found = hit => showCards(hit, hit.length > 1 ? '可能是下面其中一張，請用卡圖核對。' : '請用卡圖核對。');
