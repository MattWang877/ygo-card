// 主流程：選圖、辨識步驟、啟動
// 自動更新：有新版就重新整理，但不打斷正在拍照或查卡的人
const offline = navigator.serviceWorker;
let used = false, updated = false, hiddenAt = 0;
const refresh = () => { if (updated && !used) location.reload(); };
if (offline) {
  const hadOld = offline.controller;
  for (const type of ['pointerdown', 'keydown', 'input']) addEventListener(type, () => { used = true; }, true);
  offline.addEventListener('controllerchange', () => { if (hadOld) { updated = true; refresh(); } });
}
function startOffline(){
  if (offline) offline.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      // 放在背景超過 5 分鐘，視為重新開始使用
      if (Date.now() - hiddenAt > 5 * 60000) used = false;
      refresh();
      reg.update().catch(() => {});
    });
  }).catch(() => {});
}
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
    cards = cards || await loading;
    let hit = [], english = false;
    const end = Date.now() + 20000;   // 最多花 20 秒，免得一直等
    const stop = () => run !== latest || hit.length > 0 || Date.now() > end;
    // 依序試，任何一種讀法先認出來就全部停止
    const scan = async (jobs, read) => {
      for (const job of jobs) {
        if (stop()) return;
        const got = await read(...job);
        if (got.length && !hit.length) hit = got;
      }
    };
    // 第一步：讀密碼，最快也最準，多半不到一秒
    const codes = modes => modes.flatMap(mode => list.map(card => [card, stop, mode]));
    await scan(codes([{}, { light: true }]), readCode);
    if (run !== latest) return;
    if (hit.length) return found(hit);

    // 第二步：讀效果欄。先當日文讀，讀出來是英文字母再改用英文讀
    const readEffect = async (...area) => {
      if (!english) {
        const text = await readText(...area);
        if (stop()) return [];
        english = abc(text) >= 20 && abc(text) > 2 * kana(text);
        if (!english) return matchText(text);
      }
      const text = await readText(...area, true);
      return stop() ? [] : matchEnglish(text);
    };
    const effects = list.slice(0, 2).filter(card => card !== bmp)
      .map(card => [card, ...place(card, [.03, .735, .94, .205]), 1500, '6']);
    effects.push([bmp, 0, 0, bmp.width, bmp.height, Math.min(2400, Math.max(1600, bmp.width)), '3']);

    // 再讀卡名：先讓每個候選框讀最準的位置，都讀不到再試其他位置
    const names = [...list.map(card => [card, NAME_SPOTS[0]]), ...list.flatMap(card => NAME_SPOTS.slice(1).map(spot => [card, spot]))];
    // 同時換幾種讀法再試密碼，哪邊先認出來就用哪邊
    const words = scan(effects, readEffect).then(() => scan(names, (card, spot) => readName(card, spot, stop, english)));
    const more = scan(codes([{ tall: 180 }, { soft: false, tall: 180 }, { light: true, soft: false, tall: 180 }]), readCode);
    const won = task => task.then(() => hit.length ? null : new Promise(() => {}));
    await Promise.race([won(words), won(more), Promise.all([words, more])]);
    if (run !== latest) return;
    if (hit.length) return found(hit);
    say('認不出來。閃卡請一次拍一張、靠近拍清楚左下角的數字和效果欄，或直接輸入卡名。');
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
])).then(() => { ready.textContent = '辨識功能已就緒。'; return loadEnglish().catch(() => {}); })
  .catch(() => { ready.textContent = '辨識資料還沒下載完成，拍照時會再試一次。'; })
  // 等網頁自己的資料都載完才做離線快取，兩邊同時抓同一個大檔案會互相衝突
  .finally(() => setTimeout(startOffline, 500));

$('form').addEventListener('submit', e => {
  e.preventDefault();
  const q = $('query').value.trim();
  if (q) search(q);
});
