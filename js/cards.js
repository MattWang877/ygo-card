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

// 卡圖來自百鴿圖庫，有些網路連過去很慢或連不上：3 秒沒載完就同時走圖片代理，哪邊先到用哪邊
function cardPic(c){
  const box = el('div', '', 'pic'), note = el('span', '', 'sub');
  const source = 'cdn.233.momobako.com/ygopro/pics/' + c[0] + '.jpg';
  const load = () => {
    let done = false, failed = 0, proxied = false;
    const fail = () => {
      if (done) return;
      done = true;
      note.textContent = '卡圖載入失敗，點這裡重試';
      box.onclick = load;
    };
    const attempt = src => {
      const img = el('img');
      img.alt = c[2] + ' 卡圖';
      img.onload = () => { if (!done) { done = true; box.replaceChildren(img); } };
      img.onerror = () => { failed++; if (failed === 2) fail(); else proxy(); };
      img.src = src;
    };
    const proxy = () => {
      if (done || proxied) return;
      proxied = true;
      attempt('https://wsrv.nl/?url=' + source);
    };
    box.onclick = null;
    note.textContent = '卡圖載入中…';
    box.replaceChildren(note);
    attempt('https://' + source);
    setTimeout(proxy, 3000);
    setTimeout(fail, 20000);
  };
  load();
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
