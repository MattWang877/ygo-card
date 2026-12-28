// 電腦版鏡頭拍照視窗
// 電腦瀏覽器會忽略 capture、直接開檔案選擇器，所以改用網頁鏡頭；手機與平板仍開內建相機
const cam = $('cam'), video = $('video');
let stream, camRun = 0, camId = '', camName = '';
// 記名稱而不是 ID：瀏覽器重新整理後可能會換掉鏡頭 ID
try { camName = localStorage.getItem('camName') || ''; } catch (err) {}
const getCams = async () => (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput' && d.deviceId);
function stopCam(){
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = video.srcObject = null;
}
$('photo').addEventListener('click', e => {
  if (matchMedia('(pointer: coarse)').matches) return;
  e.preventDefault();
  openCam();
});

async function openCam(){
  const run = ++camRun;
  $('shoot').disabled = true;
  $('camMsg').textContent = '正在開啟鏡頭，請允許瀏覽器使用鏡頭…';
  stopCam();
  if (!cam.open) cam.showModal();
  try {
    if (!navigator.mediaDevices) throw new Error('unsupported');
    // 已授權過就能先查到名稱，直接開上次選的鏡頭
    const saved = async () => camName && (await getCams()).find(d => d.label === camName);
    if (!camId) camId = (await saved())?.deviceId || '';
    if (run !== camRun) return;
    const s = await navigator.mediaDevices.getUserMedia({ video: { ...(camId && { deviceId: { exact: camId } }), width: { ideal: 1920 }, height: { ideal: 1080 } } });
    // 等待授權時視窗已關掉，就立刻關閉鏡頭
    if (run !== camRun) return s.getTracks().forEach(t => t.stop());
    stream = s;
    // 剛授權才看得到名稱：開到別的鏡頭就換成上次選的
    if (!camId) {
      const d = await saved();
      if (run !== camRun) return;
      if (d && d.label !== s.getVideoTracks()[0].label) { camId = d.deviceId; return openCam(); }
    }
    video.srcObject = s;
    await video.play();
    if (run !== camRun) return;
    $('camMsg').textContent = '把整張卡放進畫面，對焦清楚後按「拍下」。';
    listCams(run);
    $('shoot').disabled = false;
  } catch (err) {
    if (run !== camRun) return;
    // 上次選的鏡頭已經不在：改用預設鏡頭
    if (camId && err.name === 'OverconstrainedError') { camId = camName = ''; return openCam(); }
    $('camMsg').textContent = ({
      NotAllowedError: '鏡頭權限被拒絕，請在瀏覽器網址列旁允許鏡頭後再試',
      NotFoundError: '找不到鏡頭',
      NotReadableError: '鏡頭打不開，可能正被其他程式使用'
    }[err.name] || '這個瀏覽器無法開啟鏡頭') + '。也可以取消後改用「上傳圖片」。';
    listCams(run);
  }
}

// 電腦可能有好幾個鏡頭（例如 Windows「手機連結」的虛擬鏡頭），兩個以上才顯示選單
async function listCams(run){
  if (!navigator.mediaDevices) return;
  const list = await getCams();
  if (run !== camRun) return;
  $('camList').replaceChildren(...list.map((d, i) => new Option(d.label || '鏡頭 ' + (i + 1), d.deviceId)));
  $('camList').value = stream ? stream.getVideoTracks()[0].getSettings().deviceId : camId;
  $('camList').hidden = list.length < 2;
  if (stream && list.length > 1) $('camMsg').textContent += '畫面不對的話，請在上方換一個鏡頭。';
}
$('camList').addEventListener('change', () => {
  camId = $('camList').value;
  camName = $('camList').selectedOptions[0].text;
  try { localStorage.setItem('camName', camName); } catch (err) {}
  openCam();
});

// 按取消、按 Esc、拍完都會觸發 close，統一在這裡關鏡頭
cam.addEventListener('close', () => {
  camRun++;
  stopCam();
});
$('camClose').addEventListener('click', () => cam.close());
$('shoot').addEventListener('click', () => {
  const shot = crop(video, 0, 0, video.videoWidth, video.videoHeight, 1);
  cam.close();
  shot.toBlob(b => { if (b) useImage(b); else say('拍照失敗，請再試一次。'); }, 'image/jpeg', .95);
});
