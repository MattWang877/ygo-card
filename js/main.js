// 主流程：選圖、辨識步驟、啟動
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

let bmp, url;

async function pick(e){
  const file = e.target.files[0];
  e.target.value = '';
  if (file) useImage(file);
}

async function useImage(file){
  latest++;
  $('results').replaceChildren();
  $('query').value = '';
  try { bmp = await createImageBitmap(file); } catch (err) { return say('這張圖片讀不了，請改用 JPG。'); }
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(file);
  $('preview').src = url;
  $('preview').hidden = false;
  auto();
}
$('photo').addEventListener('change', pick);
$('album').addEventListener('change', pick);

async function auto(){
  const run = ++latest;
  $('results').replaceChildren();
  say('尋找卡片中…');
  try {
    await new Promise(ok => setTimeout(ok, 30));
    const list = [...findCards(bmp), bmp];
    say('辨識中…');
    // 第一步：讀效果欄（不受卡名反光影響）。先當日文讀，看不出是日文再當英文讀
    let english = false, japanese = false;
    const tryText = async (...area) => {
      for (const en of [false, true]) {
        if (en ? japanese : english) continue;
        const { hit, sure } = await readText(...area, en);
        if (run !== latest || hit.length) return hit;
        if (sure && en) english = true;
        if (sure && !en) japanese = true;
      }
      return [];
    };
    for (const card of list.slice(0, -1)) {
      const hit = await tryText(card, .05 * card.width, .735 * card.height, .9 * card.width, .2 * card.height, 1500, '6');
      if (run !== latest) return;
      if (hit.length) return found(hit);
    }
    const whole = await tryText(bmp, 0, 0, bmp.width, bmp.height, Math.min(2400, Math.max(1600, bmp.width)), '3');
    if (run !== latest) return;
    if (whole.length) return found(whole);
    // 第二步：卡名與密碼。先讓每個候選框讀卡名位置，都讀不到再試其他位置
    const langs = english ? [true] : japanese ? [false] : [false, true];
    for (const [from, to] of [[0, 1], [1, SPOTS.length]]) {
      for (const card of list) for (const [x, y, w, h] of SPOTS.slice(from, to)) {
        const hit = await recognize(x * card.width, y * card.height, w * card.width, h * card.height, run, card, langs);
        if (run !== latest) return;
        if (hit.length) return found(hit);
      }
    }
    say('認不出來。閃卡請一次拍一張、靠近拍清楚下面的效果欄，或直接輸入卡名。');
  } catch (err) {
    if (run === latest) say('辨識失敗，請手動輸入。' + (err.message || err));
  }
}

// 一打開就在背景下載辨識資料，按拍照時多半已經好了
const ready = $('ready');
loading.then(() => Promise.all([
  loadTexts(),
  getWorker('eng', {tessedit_char_whitelist:'0123456789 ', tessedit_pageseg_mode:'7'}),
  getWorker('jpn', {tessedit_pageseg_mode:'7'})
])).then(() => { ready.textContent = '辨識功能已就緒。'; loadEnglish().catch(() => {}); })
  .catch(() => { ready.textContent = '辨識資料還沒下載完成，拍照時會再試一次。'; });

$('form').addEventListener('submit', e => {
  e.preventDefault();
  const q = $('query').value.trim();
  if (q) search(q);
});
