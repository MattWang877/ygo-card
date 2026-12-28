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

// 找卡片：先把照片轉正，再找長寬比 59:86、版面符合卡片的矩形。
// 只看外框會被桌墊紋路騙，所以連卡圖框、效果框的位置一起比對（數字是佔卡片寬高的比例：左、右、上、下）
const LAYOUT = [[0, 1, 0, 1], [.105, .895, .17, .708], [.055, .945, .737, .945]];
function findCards(src){
  const s = Math.min(1, 640 / Math.max(src.width, src.height));
  const W = Math.round(src.width * s), H = Math.round(src.height * s);
  const gray = angle => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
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
  // 分數：三個框的橫線與直線共 12 條，各 0～1 分
  const score = (x, y, w) => {
    const h = Math.round(w * 86 / 59);
    if (x < 2 || y < 2 || x + w > W - 3 || y + h > H - 3) return 0;
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      const [a, b, c, d] = LAYOUT[k];
      const l = x + Math.round(a * w), r = x + Math.round(b * w), t = y + Math.round(c * h), u = y + Math.round(d * h);
      sum += hline(t, l, r) + hline(u, l, r);
      // 橫線都對不上就不用再算直線
      if (sum < .5 * k) return 0;
      sum += vline(l, t, u) + vline(r, t, u);
    }
    return sum;
  };
  // 先跳著粗找，再把前幾名微調到最準
  let found = [];
  for (let w = Math.round(W * .25); w < W - 4; w += 4)
    for (let y = 2; y + w * 86 / 59 < H - 2; y += 4) for (let x = 2; x + w < W - 2; x += 4) {
      const v = score(x, y, w);
      if (v > 3.5) found.push({ x, y, w, v });
    }
  found.sort((p, q) => q.v - p.v);
  found = found.slice(0, 40).map(f => {
    for (const d of [3, 2, 1, 1]) {
      let best = f;
      for (const dw of [-d, 0, d]) for (const dy of [-d, 0, d]) for (const dx of [-d, 0, d]) {
        const v = score(f.x + dx, f.y + dy, f.w + dw);
        if (v > best.v) best = { x: f.x + dx, y: f.y + dy, w: f.w + dw, v };
      }
      f = best;
    }
    return { ...f, h: Math.round(f.w * 86 / 59) };
  }).sort((p, q) => q.v - p.v);
  const keep = [];
  for (const f of found) {
    if (keep.every(k => Math.abs(k.x - f.x) + Math.abs(k.y - f.y) + Math.abs(k.w - f.w) > f.w * .12)) keep.push(f);
    if (keep.length === 4) break;
  }
  // 依原解析度把每個候選框轉正裁出來
  return keep.map(k => {
    const c = document.createElement('canvas');
    // 四周多留一點，框稍微偏掉時文字才不會被切到
    c.pad = Math.round(k.w / s * .05);
    c.width = Math.round(k.w / s) + 2 * c.pad; c.height = Math.round(k.h / s) + 2 * c.pad;
    const g = c.getContext('2d');
    g.translate(c.pad - k.x / s, c.pad - k.y / s); g.translate(src.width / 2, src.height / 2); g.rotate(-angle);
    g.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  });
}

// 卡片上卡名與密碼的位置（佔卡片寬高的比例）
const NAME_SPOTS = [[.04,.03,.78,.09], [.03,.015,.82,.12], [.07,.06,.73,.065], [.04,.045,.72,.065]];
const CODE_SPOT = [-.03, .93, .28, .065];

// 把「佔卡片的比例」換成畫布上的像素位置
function place(card, [x, y, w, h]){
  const pad = card.pad || 0, cw = card.width - 2 * pad, ch = card.height - 2 * pad;
  return [pad + x * cw, pad + y * ch, w * cw, h * ch];
}

// 從左下角挑出密碼：找一排大小相近的字，去掉框線和花紋後畫成白底黑字。
// light：找淺色字（黑色的超量卡）；soft：保留灰階筆畫，字很淡很糊時比較不會斷
function pickDigits(src, light, soft){
  const W = src.width, H = src.height, p = src.getContext('2d').getImageData(0, 0, W, H).data;
  const a = new Float32Array(W * H), sum = new Float64Array((W + 1) * (H + 1));
  for (let i = 0; i < W * H; i++) a[i] = (p[i*4] * .3 + p[i*4+1] * .59 + p[i*4+2] * .11) * (light ? -1 : 1);
  for (let y = 0; y < H; y++) for (let x = 0, row = 0; x < W; x++) {
    row += a[y*W + x];
    sum[(y+1)*(W+1) + x+1] = sum[y*(W+1) + x+1] + row;
  }
  // 門檻跟著照片的明暗差調整，太暗的照片也適用
  const sorted = Float32Array.from(a).sort(), range = sorted[Math.floor(W * H * .95)] - sorted[Math.floor(W * H * .05)];
  const gap = Math.max(4, range * (soft ? .05 : .08));
  const mean = new Float32Array(W * H);
  // 比周圍平均深的點才算筆畫，明暗不均也不怕
  const R = Math.round(H * .13), ink = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const l = Math.max(0, x - R), r = Math.min(W, x + R + 1), t = Math.max(0, y - R), b = Math.min(H, y + R + 1);
    const i = y * W + x;
    mean[i] = (sum[b*(W+1) + r] - sum[t*(W+1) + r] - sum[b*(W+1) + l] + sum[t*(W+1) + l]) / ((r - l) * (b - t));
    if (a[i] < mean[i] - gap) ink[i] = 1;
  }
  // 把相連的點歸成一個個字
  const parts = [];
  for (let i = 0; i < W * H; i++) {
    if (ink[i] !== 1) continue;
    const q = [i]; ink[i] = 2;
    let l = W, r = 0, t = H, b = 0;
    for (let k = 0; k < q.length; k++) {
      const x = q[k] % W, y = (q[k] - x) / W;
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const u = x + dx, v = y + dy, j = v * W + u;
        if (u >= 0 && u < W && v >= 0 && v < H && ink[j] === 1) { ink[j] = 2; q.push(j); }
      }
    }
    const w = r - l + 1, h = b - t + 1;
    if (h > H * .15 && h < H * .5 && w < h * 2.4 && l > 0 && r < W - 1) parts.push({ l, r, t, b, w, h, q });
  }
  // 找最長的一排：高度相近、上下對齊、間隔不大
  let best = [];
  for (const f of parts) {
    const row = [f];
    for (const g of parts.filter(g => g.l > f.l).sort((x, y) => x.l - y.l)) {
      const last = row[row.length - 1];
      if (Math.abs(g.h - f.h) < f.h * .35 && Math.abs(g.b - last.b) < f.h * .3 && g.l - last.r < f.h * .8 && g.l > last.l + 1) row.push(g);
    }
    const wide = c => c[c.length - 1].r - c[0].l;
    if (row.length > best.length || (row.length === best.length && row.length && wide(row) > wide(best))) best = row;
  }
  if (best.length < 5) return null;
  const x0 = best[0].l, x1 = best[best.length - 1].r, y0 = Math.min(...best.map(c => c.t)), y1 = Math.max(...best.map(c => c.b));
  const m = Math.round((y1 - y0) * .5), c = document.createElement('canvas');
  c.width = x1 - x0 + 1 + 2 * m; c.height = y1 - y0 + 1 + 2 * m;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  if (soft) {
    const e = Math.round(m * .5);
    for (let y = Math.max(0, y0 - e); y <= Math.min(H - 1, y1 + e); y++) for (let x = Math.max(0, x0 - e); x <= Math.min(W - 1, x1 + e); x++) {
      const v = Math.round(255 + (a[y*W + x] - mean[y*W + x]) * 900 / range);
      if (v < 255) { g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x - x0 + m, y - y0 + m, 1, 1); }
    }
    return c;
  }
  g.fillStyle = '#000';
  for (const f of best) for (const i of f.q) g.fillRect(i % W - x0 + m, Math.floor(i / W) - y0 + m, 1, 1);
  return c;
}
