// 影像處理：裁切、反白、找出照片裡的卡片外框
// 把照片的一塊放大畫到畫布上（不用 ctx.filter，iPhone Safari 不支援）
function crop(bmp, x, y, w, h, scale){
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(bmp, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

// 灰階反白：卡名常是淺色字，反白後比較好認
function invert(src){
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) p[i] = p[i+1] = p[i+2] = 255 - (p[i] * 0.3 + p[i+1] * 0.59 + p[i+2] * 0.11);
  g.putImageData(d, 0, 0);
  return c;
}

// 找卡片外框：先把照片轉正，再找長寬比 59:86、四邊都有明顯邊緣的矩形
function findCards(src){
  const s = Math.min(1, 480 / Math.max(src.width, src.height));
  const W = Math.round(src.width * s), H = Math.round(src.height * s);
  const gray = angle => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.translate(W / 2, H / 2); g.rotate(-angle); g.drawImage(src, -W / 2, -H / 2, W, H);
    const d = g.getImageData(0, 0, W, H).data, out = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) out[i] = d[i*4] * .3 + d[i*4+1] * .59 + d[i*4+2] * .11;
    return out;
  };
  // 傾斜角度：哪個角度下邊緣點最能排成直線與橫線
  let a = gray(0);
  const pts = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (Math.hypot(a[i+1] - a[i-1], a[i+W] - a[i-W]) > 50) pts.push(x - W / 2, y - H / 2);
  }
  const step = 2 * Math.max(1, Math.ceil(pts.length / 16000)), size = W + H;
  let deg = 0, top = 0;
  for (let k = -25; k <= 25; k += .5) {
    const c = Math.cos(k * Math.PI / 180), n = Math.sin(k * Math.PI / 180);
    const px = new Int32Array(size), py = new Int32Array(size);
    for (let i = 0; i < pts.length; i += step) {
      px[Math.round(pts[i] * c + pts[i+1] * n + size / 2)]++;
      py[Math.round(pts[i+1] * c - pts[i] * n + size / 2)]++;
    }
    let v = 0;
    for (let i = 0; i < size; i++) v += px[i] * px[i] + py[i] * py[i];
    if (v > top) { top = v; deg = k; }
  }
  const angle = deg * Math.PI / 180;
  if (deg) a = gray(angle);
  // 直邊與橫邊（加粗 2 像素容許一點透視歪斜）
  const V = new Uint8Array(W * H), Hz = new Uint8Array(W * H);
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x, gx = Math.abs(a[i+1] - a[i-1]), gy = Math.abs(a[i+W] - a[i-W]);
    if (gx > 22 && gx > gy) for (let d = -2; d <= 2; d++) V[i+d] = 1;
    if (gy > 22 && gy > gx) for (let d = -2; d <= 2; d++) Hz[i+d*W] = 1;
  }
  const cols = new Int32Array((W + 1) * (H + 1)), rows = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    cols[(y+1)*W + x] = cols[y*W + x] + V[y*W + x];
    rows[y*(W+1) + x + 1] = rows[y*(W+1) + x] + Hz[y*W + x];
  }
  const vline = (x, y1, y2) => (cols[y2*W + x] - cols[y1*W + x]) / (y2 - y1);
  const hline = (y, x1, x2) => (rows[y*(W+1) + x2] - rows[y*(W+1) + x1]) / (x2 - x1);
  const found = [];
  for (let w = Math.round(W * .25); w < W - 4; w += 3) {
    const h = Math.round(w * 86 / 59);
    if (h >= H - 4) break;
    for (let y = 2; y + h < H - 2; y += 3) for (let x = 2; x + w < W - 2; x += 3) {
      const t = hline(y, x, x+w); if (t < .45) continue;
      const l = vline(x, y, y+h); if (l < .45) continue;
      const r = vline(x+w, y, y+h), b = hline(y+h, x, x+w);
      const min = Math.min(t, l, r, b);
      if (min < .45) continue;
      found.push({ x, y, w, h, score: (t + l + r + b) / 4 * Math.pow(w / W, 2) });
    }
  }
  found.sort((p, q) => q.score - p.score);
  const keep = [];
  for (const f of found) {
    if (keep.every(k => Math.abs(k.x - f.x) + Math.abs(k.y - f.y) + Math.abs(k.w - f.w) > W * .08)) keep.push(f);
    if (keep.length === 5) break;
  }
  // 依原解析度把每個候選框轉正裁出來
  return keep.map(k => {
    const c = document.createElement('canvas');
    c.width = Math.round(k.w / s); c.height = Math.round(k.h / s);
    const g = c.getContext('2d');
    g.translate(-k.x / s, -k.y / s); g.translate(src.width / 2, src.height / 2); g.rotate(-angle);
    g.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  });
}

// 卡片上卡名與密碼的位置（佔卡片寬高的比例）
const SPOTS = [[.04,.03,.78,.09], [.03,.015,.82,.12], [.07,.06,.73,.065], [.04,.045,.72,.065], [.025,.935,.2,.045], [.01,.92,.26,.07], [.03,.945,.16,.035]];
