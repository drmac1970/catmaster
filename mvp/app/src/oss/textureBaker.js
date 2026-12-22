// CR-0023：高解析動漫外觀、寶石貓瞳、真實貓毛花紋與高訂服飾 UV 烘焙引擎
// 100% 依實測 VRoid CC0 UV 座標繪製（零盲畫、保留原模型布料褶皺陰影與 MToon 質感）
import * as THREE from 'three';

function hexToRgb(hex) {
  const c = new THREE.Color(hex || '#ffffff');
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

function rgba(hex, a = 1) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function mixHex(hexA, hexB, t) {
  const a = new THREE.Color(hexA || '#ffffff');
  const b = new THREE.Color(hexB || '#000000');
  return '#' + a.lerp(b, t).getHexString();
}

function shiftHex(hex, dl = 0, ds = 0) {
  const c = new THREE.Color(hex || '#ffffff');
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.max(0, Math.min(1, hsl.s + ds)), Math.max(0, Math.min(1, hsl.l + dl)));
  return '#' + c.getHexString();
}

// 確定性偽亂數（讓玳瑁／三花／虎斑花紋每次重繪都一致且自然）
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toCanvasTex(canvas, origTex) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = origTex ? origTex.flipY : false;
  if (origTex) {
    tex.wrapS = origTex.wrapS;
    tex.wrapT = origTex.wrapT;
    tex.repeat.copy(origTex.repeat);
    tex.offset.copy(origTex.offset);
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// =========================================================================
// CR-0032：照片毛色拓撲（Coat Identity Map）同步解碼／投影工具
// 把分析階段由原照去背蒸餾的 24×24 RGBA 拓撲還原成 canvas，並以最近鄰遞迴補洞成連續毛色場，
// 供髮絲 UV、貓耳、貓尾投影使用（零外部圖檔、零非同步載入、100% 通用）。
// =========================================================================
const _coatCache = new Map();
function _getCoatCanvas(pal) {
  const cm = pal?.catDna?.coatMap || pal?.coatMap;
  if (!cm || !cm.rgba) return null;
  const key = cm.w + 'x' + cm.h + ':' + cm.rgba;
  if (_coatCache.has(key)) return _coatCache.get(key);
  try {
    const bin = atob(cm.rgba);
    const w = cm.w || 24, h = cm.h || 24;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < Math.min(bin.length, rgba.length); i++) rgba[i] = bin.charCodeAt(i);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d');
    const img = cx.createImageData(w, h);
    img.data.set(rgba);
    // 補洞：透明格取四鄰居有效色平均，重複遞迴直到全滿（避免 UV 採樣出現黑洞）
    for (let pass = 0; pass < 10; pass++) {
      let holes = 0;
      const next = new Uint8ClampedArray(img.data);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const k = (y * w + x) * 4;
        if (img.data[k + 3] > 128) continue;
        let r = 0, g = 0, b = 0, n = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nk = (ny * w + nx) * 4;
          if (img.data[nk + 3] < 128) continue;
          r += img.data[nk]; g += img.data[nk + 1]; b += img.data[nk + 2]; n++;
        }
        if (n > 0) { next[k] = r / n; next[k + 1] = g / n; next[k + 2] = b / n; next[k + 3] = 255; holes++; }
      }
      img.data.set(next);
      if (!holes) break;
    }
    // 仍未覆蓋的極端空格填入前景主色（pal.primaryColor）
    const fc = hexToRgb(pal.primaryColor || '#c98a52');
    for (let k = 0; k < img.data.length; k += 4) {
      if (img.data[k + 3] < 128) { img.data[k] = fc[0]; img.data[k + 1] = fc[1]; img.data[k + 2] = fc[2]; img.data[k + 3] = 255; }
    }
    cx.putImageData(img, 0, 0);
    const out = { canvas: cv, w, h, cm };
    if (_coatCache.size > 24) _coatCache.clear();
    _coatCache.set(key, out);
    return out;
  } catch {
    return null;
  }
}

function _bilinearCoat(buf, w, h, fx, fy) {
  const x = Math.max(0, Math.min(w - 1.001, fx * (w - 1)));
  const y = Math.max(0, Math.min(h - 1.001, fy * (h - 1)));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const tx = x - x0, ty = y - y0;
  const k00 = (y0 * w + x0) * 4, k10 = (y0 * w + x1) * 4, k01 = (y1 * w + x0) * 4, k11 = (y1 * w + x1) * 4;
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    out[c] = (buf[k00 + c] * (1 - tx) + buf[k10 + c] * tx) * (1 - ty) + (buf[k01 + c] * (1 - tx) + buf[k11 + c] * tx) * ty;
  }
  return out;
}

function _coatRegionAvg(pal, x0, y0, x1, y1) {
  const coat = _getCoatCanvas(pal);
  if (!coat) return null;
  const cx = coat.canvas.getContext('2d');
  const ix0 = Math.max(0, Math.floor(x0 * coat.w)), ix1 = Math.min(coat.w, Math.ceil(x1 * coat.w));
  const iy0 = Math.max(0, Math.floor(y0 * coat.h)), iy1 = Math.min(coat.h, Math.ceil(y1 * coat.h));
  if (ix1 <= ix0 || iy1 <= iy0) return null;
  const d = cx.getImageData(ix0, iy0, ix1 - ix0, iy1 - iy0).data;
  // CR-0032：以 HSV 飽和度加權平均（避免大片白／奶油色把橘虎斑耳、玳瑁耳的招牌色稀釋成灰白）
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const R = d[i], G = d[i + 1], B = d[i + 2];
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    const sat = mx > 0 ? (mx - mn) / mx : 0;
    const wt = 0.12 + sat * sat * 1.1 + (sat > 0.18 ? sat * 0.55 : 0);
    r += R * wt; g += G * wt; b += B * wt; n += wt;
  }
  if (!n) return null;
  return '#' + [r / n, g / n, b / n].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// 將照片拓撲以「頭臉為主、縱向髮流拉伸＋有機擺動」投影進髮絲 UV（髮根＝頭頂、髮尾＝下臉／胸口）
function _paintPhotoCoatHair(ctx, W, H, pal) {
  const coat = _getCoatCanvas(pal);
  if (!coat) return false;
  const TW = 288, TH = 512;
  const tmp = document.createElement('canvas'); tmp.width = TW; tmp.height = TH;
  const tctx = tmp.getContext('2d');
  const img = tctx.createImageData(TW, TH);
  const data = img.data;
  const srcRaw = coat.canvas.getContext('2d').getImageData(0, 0, coat.w, coat.h).data;
  // CR-0032：對 24×24 拓撲做 2 次 3×3 柔化，降低色塊放大到髮絲後的硬邊感
  const src = new Uint8ClampedArray(srcRaw);
  for (let pass = 0; pass < 2; pass++) {
    const prev = new Uint8ClampedArray(src);
    for (let y = 0; y < coat.h; y++) for (let x = 0; x < coat.w; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = Math.max(0, Math.min(coat.w - 1, x + dx)), yy = Math.max(0, Math.min(coat.h - 1, y + dy));
        const kk = (yy * coat.w + xx) * 4; r += prev[kk]; g += prev[kk + 1]; b += prev[kk + 2]; n++;
      }
      const k = (y * coat.w + x) * 4; src[k] = r / n; src[k + 1] = g / n; src[k + 2] = b / n; src[k + 3] = 255;
    }
  }
  const pr = hexToRgb(pal.primaryColor || '#c98848');
  const tipMix = (v) => { const t = Math.max(0, Math.min(1, (v - 0.58) / 0.42)); return t * t * (3 - 2 * t) * 0.42; };
  const seed = (pal.primaryColor || '#c98848').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  for (let y = 0; y < TH; y++) {
    const v = y / (TH - 1);
    for (let x = 0; x < TW; x++) {
      const u = x / (TW - 1);
      // 頭頂→下臉：只取照片前景上半 6 成（頭臉／胸口），避免全身遠景把尾巴花紋帶到瀏海
      const wave = Math.sin(v * Math.PI * 1.15 + u * 2.2 + (seed % 7)) * 0.018 + Math.sin(u * Math.PI * 3.1 + v * 2.7) * 0.012;
      const sy = 0.018 + Math.max(0, Math.min(0.98, v * 0.61 + wave * (0.25 + 0.75 * v)));
      // 橫向略微內縮＋S 型微擺，保留左右不對稱斑塊位置（例如白額心在左／右側）
      const drift = Math.sin(v * 2.9 + (seed % 11)) * 0.028 * (0.3 + v);
      const sx = 0.5 + (u - 0.5) * (0.90 - 0.10 * Math.sin(v * Math.PI)) + drift;
      const c = _bilinearCoat(src, coat.w, coat.h, Math.max(0, Math.min(1, sx)), sy);
      // 髮尾逐漸向主色靠攏（保留頭頂／瀏海最忠實的斑紋辨識，同時避免白胸色塊在深色髮尾形成硬白塊）
      const tm = tipMix(v);
      c[0] = c[0] * (1 - tm) + pr[0] * tm; c[1] = c[1] * (1 - tm) + pr[1] * tm; c[2] = c[2] * (1 - tm) + pr[2] * tm;
      // 縱向髮束微明暗（固定於 x，模擬絲束起伏，不是橫向條紋）
      const strand = Math.sin(u * 83.0 + Math.sin(v * 3.4 + u * 7.0) * 1.1) * 0.5 + Math.sin(u * 177.0 + v * 1.3) * 0.28;
      const shade = 1.0 + strand * 0.085 + (1 - v) * 0.055 - v * 0.03;
      const k = (y * TW + x) * 4;
      data[k] = Math.max(0, Math.min(255, c[0] * shade));
      data[k + 1] = Math.max(0, Math.min(255, c[1] * shade));
      data[k + 2] = Math.max(0, Math.min(255, c[2] * shade));
      data[k + 3] = 255;
    }
  }
  tctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, 0, 0, W, H);
  // 側向／耳際分區色輕微融合（保留照片左右耳毛色差異，避免完全被拓撲塗平）
  const dna = pal.catDna || {};
  if (dna.leftHairColor && dna.rightHairColor) {
    const gl = ctx.createLinearGradient(0, 0, W, 0);
    gl.addColorStop(0.0, rgba(dna.leftHairColor, 0.14));
    gl.addColorStop(0.35, rgba(dna.leftHairColor, 0));
    gl.addColorStop(0.65, rgba(dna.rightHairColor, 0));
    gl.addColorStop(1.0, rgba(dna.rightHairColor, 0.14));
    ctx.fillStyle = gl;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  return true;
}

function _paintPhotoCoatTail(ctx, W, H, pal) {
  const coat = _getCoatCanvas(pal);
  if (!coat) return false;
  const src = coat.canvas.getContext('2d').getImageData(0, 0, coat.w, coat.h).data;
  const img = ctx.createImageData(W, H);
  const d = img.data;
  // 以照片前景中央 58% 欄位的「縱向毛色剖面」＋柔波紋映射到尾管環紋：白胸→白尾尖、黑背→深色尾身
  for (let y = 0; y < H; y++) {
    // canvas y=0 是尾尖（v=1）；尾根 y=H
    const v = 1 - y / (H - 1);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const ripple = Math.sin(u * Math.PI * 6 + v * 15) * 0.016 + Math.sin(u * Math.PI * 2 + v * 9) * 0.01;
      const sy = Math.max(0.02, Math.min(0.98, 0.10 + (v + ripple) * 0.86));
      const sx = 0.5 + Math.sin(u * Math.PI * 2 + v * 8) * 0.14;
      const c = _bilinearCoat(src, coat.w, coat.h, sx, sy);
      const fur = 1.0 + (Math.sin(u * 120 + v * 4) * 0.5 + Math.sin(u * 233 + v * 9) * 0.3) * 0.07;
      const k = (y * W + x) * 4;
      d[k] = Math.max(0, Math.min(255, c[0] * fur));
      d[k + 1] = Math.max(0, Math.min(255, c[1] * fur));
      d[k + 2] = Math.max(0, Math.min(255, c[2] * fur));
      d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return true;
}

// 提取原貼圖的正規化亮暗摺皺遮罩（保留 3D 原有的布料褶皺與髮絲筆觸）
function extractLumaMap(origTex, targetW, targetH, minL = 0.55, maxL = 1.0, gamma = 0.8) {
  const c = document.createElement('canvas');
  c.width = targetW; c.height = targetH;
  const ctx = c.getContext('2d');
  if (!origTex?.image) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    return c;
  }
  ctx.drawImage(origTex.image, 0, 0, targetW, targetH);
  const id = ctx.getImageData(0, 0, targetW, targetH);
  const d = id.data;
  let lo = 1, hi = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 12) continue;
    const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    if (l < lo) lo = l;
    if (l > hi) hi = l;
  }
  const span = Math.max(0.08, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 12) continue;
    const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const norm = Math.pow(Math.max(0, Math.min(1, (l - lo) / span)), gamma);
    const v = Math.round((minL + (maxL - minL) * norm) * 255);
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(id, 0, 0);
  return c;
}

// =========================================================================
// 1. 寶石感大眼貓瞳（1024x512 EyeIris + EyeHighlight）
// 實測 UV：左眼中心 (0.248, 0.49)，右眼中心 (0.752, 0.49)，半徑 rx=0.114, ry=0.248
// =========================================================================
export function bakeJewelEyeIris(origTex, eyeHex, pal = null) {
  const W = 2048, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const deepRim = shiftHex(eyeHex, -0.38, 0.12);
  const darkTop = shiftHex(eyeHex, -0.24, 0.15);
  const midGem = shiftHex(eyeHex, 0.03, 0.22);
  const brightLow = shiftHex(eyeHex, 0.30, 0.18);
  const glowCrescent = shiftHex(eyeHex, 0.44, 0.12);
  const warmAccent = mixHex(glowCrescent, '#fff2c8', 0.45);

  const centers = [0.248 * W, 0.752 * W];
  const cy = 0.49 * H;
  const rx = 0.114 * W;
  const ry = 0.248 * H;

  for (const cx of centers) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();

    // 3A 動漫寶石多層垂直漸層（深邃上緣→飽滿寶石中層→通透流光下緣）
    const gBase = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
    gBase.addColorStop(0.0, deepRim);
    gBase.addColorStop(0.26, darkTop);
    gBase.addColorStop(0.54, midGem);
    gBase.addColorStop(0.80, brightLow);
    gBase.addColorStop(1.0, glowCrescent);
    ctx.fillStyle = gBase;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);

    // 64 絲高精細放射狀水晶虹膜纖維＋星塵金點（近看如《星穹鐵道》角色特寫）
    ctx.save();
    ctx.translate(cx, cy);
    for (let k = 0; k < 64; k++) {
      const ang = (k / 64) * Math.PI * 2;
      ctx.strokeStyle = k % 4 === 0 ? rgba(warmAccent, 0.34) : k % 2 === 0 ? rgba(glowCrescent, 0.28) : rgba(deepRim, 0.24);
      ctx.lineWidth = k % 3 === 0 ? 4.8 : 2.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * rx * 0.22, Math.sin(ang) * ry * 0.22);
      ctx.lineTo(Math.cos(ang) * rx * 0.95, Math.sin(ang) * ry * 0.95);
      ctx.stroke();
    }
    ctx.restore();

    // 下半部雙層月牙形水晶折射反光弧
    const gCres = ctx.createRadialGradient(cx, cy + ry * 0.38, ry * 0.04, cx, cy + ry * 0.35, ry * 0.58);
    gCres.addColorStop(0.0, 'rgba(255,255,255,0.96)');
    gCres.addColorStop(0.28, rgba(warmAccent, 0.90));
    gCres.addColorStop(0.58, rgba(glowCrescent, 0.52));
    gCres.addColorStop(0.82, rgba(brightLow, 0.14));
    gCres.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = gCres;
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.35, rx * 0.74, ry * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();

    // 內圈寶石細光環
    ctx.strokeStyle = rgba(warmAccent, 0.52);
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.05, rx * 0.54, ry * 0.52, 0, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // 瞳孔神態（slit 銳利豎瞳 / wide 圓亮撒嬌瞳 / balanced 寶石杏仁瞳）
    const pupilMood = pal?.catDna?.pupilMood || 'balanced';
    const prx = pupilMood === 'slit' ? rx * 0.17 : pupilMood === 'wide' ? rx * 0.42 : rx * 0.30;
    const pry = pupilMood === 'slit' ? ry * 0.58 : pupilMood === 'wide' ? ry * 0.50 : ry * 0.47;
    const gPupil = ctx.createRadialGradient(cx, cy - ry * 0.04, 4, cx, cy, Math.max(prx, pry));
    gPupil.addColorStop(0.0, '#060812');
    gPupil.addColorStop(0.58, '#101428');
    gPupil.addColorStop(pupilMood === 'slit' ? 0.74 : 0.82, rgba(deepRim, 0.92));
    gPupil.addColorStop(1.0, rgba(darkTop, 0));
    ctx.fillStyle = gPupil;
    ctx.beginPath();
    ctx.ellipse(cx, cy - ry * 0.02, prx, pry, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3A 招牌深紫靛藍上睫毛投影陰影（大幅提升眼神立體深邃度）
    const gLid = ctx.createLinearGradient(cx, cy - ry, cx, cy - ry * 0.02);
    gLid.addColorStop(0.0, 'rgba(16, 14, 38, 0.86)');
    gLid.addColorStop(0.42, 'rgba(24, 22, 54, 0.48)');
    gLid.addColorStop(0.75, 'rgba(30, 28, 62, 0.14)');
    gLid.addColorStop(1.0, 'rgba(24, 22, 54, 0)');
    ctx.fillStyle = gLid;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 1.06);

    // 眼底璀璨星芒細點
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.beginPath();
    ctx.ellipse(cx + rx * 0.34, cy + ry * 0.30, rx * 0.10, ry * 0.08, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,248,225,0.82)';
    ctx.beginPath();
    ctx.arc(cx - rx * 0.28, cy + ry * 0.36, rx * 0.045, 0, Math.PI * 2);
    ctx.fill();

    // 深色外瞳收邊環（遠看依然炯炯有神）
    ctx.strokeStyle = rgba(deepRim, 0.96);
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx - 8, ry - 8, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }
  return toCanvasTex(c, origTex);
}

export function bakeJewelEyeHighlight(origTex, pal = null) {
  const ageStage = pal?.catDna?.ageStage || 'young';
  const hiScale = ageStage === 'kitten' ? 1.28 : ageStage === 'senior' ? 0.74 : ageStage === 'middle' ? 0.86 : 1.02;
  const W = 2048, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const pairs = [
    { x1: 0.172 * W, y1: 0.402 * H, x2: 0.306 * W, y2: 0.576 * H, x3: 0.214 * W, y3: 0.335 * H },
    { x1: 0.672 * W, y1: 0.402 * H, x2: 0.806 * W, y2: 0.576 * H, x3: 0.714 * W, y3: 0.335 * H },
  ];
  for (const p of pairs) {
    // 主星芒水光高光
    ctx.save();
    ctx.translate(p.x1, p.y1);
    ctx.rotate(-0.34);
    const g1 = ctx.createRadialGradient(0, 0, 6, 0, 0, 76);
    g1.addColorStop(0, 'rgba(255,255,255,1)');
    g1.addColorStop(0.58, 'rgba(255,255,255,0.95)');
    g1.addColorStop(0.84, 'rgba(245,250,255,0.42)');
    g1.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 48 * hiScale, 68 * hiScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 次顆水潤下反光
    const g2 = ctx.createRadialGradient(p.x2, p.y2, 4, p.x2, p.y2, 32);
    g2.addColorStop(0, 'rgba(255,255,255,0.98)');
    g2.addColorStop(0.55, 'rgba(255,250,240,0.80)');
    g2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(p.x2, p.y2, 30 * hiScale, 0, Math.PI * 2);
    ctx.fill();

    // 3A 精細星點微光（引發 Bloom 微量夢幻光暈）
    const g3 = ctx.createRadialGradient(p.x3, p.y3, 2, p.x3, p.y3, 18);
    g3.addColorStop(0, 'rgba(255,255,255,0.95)');
    g3.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g3;
    ctx.beginPath();
    ctx.arc(p.x3, p.y3, 16 * hiScale, 0, Math.PI * 2);
    ctx.fill();
  }
  return toCanvasTex(c, origTex);
}

// =========================================================================
// 2. 3A 動漫次表面柔膚（SSS）容貌烘焙（2048x2048 Face_00_SKIN）
// =========================================================================
export function bakeEnhancedFace(origTex, pal = null) {
  if (!origTex?.image) return null;
  const W = 2048, H = 2048;
  const S = W / 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(origTex.image, 0, 0, W, H);

  const chub = pal?.catDna?.chubbiness || 0;
  const ageStage = pal?.catDna?.ageStage || 'young';
  const gender = pal?.gender === 'male' ? 'male' : 'female';

  // (a) 柔和下眼瞼臥蠶（Aegyo-sal）暖陰影與內眼角微紅次表面透光
  ctx.save();
  for (const side of [-1, 1]) {
    const ex = (0.5 + side * 0.175) * W;
    const ey = 0.596 * H;
    ctx.strokeStyle = 'rgba(196, 128, 118, 0.22)';
    ctx.lineWidth = 3.2 * S;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - side * 46 * S, ey - 2 * S);
    ctx.quadraticCurveTo(ex, ey + 9 * S, ex + side * 52 * S, ey - 3 * S);
    ctx.stroke();

    // 臥蠶柔和提亮光澤
    const wg = ctx.createRadialGradient(ex, ey - 3 * S, 4 * S, ex, ey - 3 * S, 36 * S);
    wg.addColorStop(0, 'rgba(255, 246, 238, 0.26)');
    wg.addColorStop(1, 'rgba(255, 246, 238, 0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.ellipse(ex, ey - 3 * S, 38 * S, 10 * S, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // (b) 雙層次表面柔霧蜜桃腮紅（胖貓更飽滿暖甜、瘦貓清透立體）
  const blushRx = Math.round((70 + chub * 22) * S);
  const blushRy = Math.round((44 + chub * 14) * S);
  const blushAlpha = Math.max(0.20, Math.min(0.44, (gender === 'male' ? 0.24 : 0.34) + chub * 0.09));
  for (const cx of [0.335 * W, 0.665 * W]) {
    const cy = 0.638 * H;
    const g = ctx.createRadialGradient(cx, cy, 8 * S, cx, cy, blushRx);
    g.addColorStop(0, 'rgba(255, 134, 136, ' + blushAlpha.toFixed(2) + ')');
    g.addColorStop(0.55, 'rgba(255, 160, 152, ' + (blushAlpha * 0.48).toFixed(2) + ')');
    g.addColorStop(1, 'rgba(255, 164, 156, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, blushRx, blushRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // 動漫蘋果肌微亮水光點（年輕／幼童）
    if (ageStage === 'kitten' || ageStage === 'young') {
      const hg = ctx.createRadialGradient(cx, cy - 10 * S, 2 * S, cx, cy - 10 * S, 18 * S);
      hg.addColorStop(0, 'rgba(255, 252, 248, 0.32)');
      hg.addColorStop(1, 'rgba(255, 252, 248, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.ellipse(cx, cy - 10 * S, 18 * S, 9 * S, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // (c) 微透粉嫩鼻尖次表面泛紅＋極細緻鼻樑高光
  const noseG = ctx.createRadialGradient(0.5 * W, 0.646 * H, 2 * S, 0.5 * W, 0.646 * H, 22 * S);
  noseG.addColorStop(0, 'rgba(255, 146, 142, 0.20)');
  noseG.addColorStop(1, 'rgba(255, 146, 142, 0)');
  ctx.fillStyle = noseG;
  ctx.beginPath();
  ctx.ellipse(0.5 * W, 0.646 * H, 22 * S, 13 * S, 0, 0, Math.PI * 2);
  ctx.fill();
  const noseHi = ctx.createRadialGradient(0.5 * W, 0.635 * H, 1 * S, 0.5 * W, 0.635 * H, 9 * S);
  noseHi.addColorStop(0, 'rgba(255, 253, 248, 0.42)');
  noseHi.addColorStop(1, 'rgba(255, 253, 248, 0)');
  ctx.fillStyle = noseHi;
  ctx.beginPath();
  ctx.ellipse(0.5 * W, 0.635 * H, 6 * S, 11 * S, 0, 0, Math.PI * 2);
  ctx.fill();

  // (d) 依年齡風格繪製精緻五官細節
  if (ageStage === 'kitten') {
    for (const cx of [0.335 * W, 0.665 * W]) {
      const cy = 0.635 * H;
      const gk = ctx.createRadialGradient(cx, cy, 4 * S, cx, cy, 88 * S);
      gk.addColorStop(0, 'rgba(255, 126, 142, 0.28)');
      gk.addColorStop(0.6, 'rgba(255, 158, 168, 0.12)');
      gk.addColorStop(1, 'rgba(255, 158, 168, 0)');
      ctx.fillStyle = gk;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 88 * S, 56 * S, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (ageStage === 'middle') {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(150, 96, 78, 0.26)';
    ctx.lineWidth = 2.2 * S;
    for (const side of [-1, 1]) {
      const ox = (0.5 + side * 0.238) * W;
      const oy = 0.568 * H;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(ox + side * 16 * S, oy - 3 * S, ox + side * 28 * S, oy - 9 * S);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ox + side * 2 * S, oy + 9 * S);
      ctx.quadraticCurveTo(ox + side * 15 * S, oy + 10 * S, ox + side * 25 * S, oy + 14 * S);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(154, 98, 80, 0.22)';
    ctx.lineWidth = 2.4 * S;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo((0.5 + side * 0.068) * W, 0.668 * H);
      ctx.quadraticCurveTo((0.5 + side * 0.095) * W, 0.706 * H, (0.5 + side * 0.098) * W, 0.742 * H);
      ctx.stroke();
    }
    if (gender === 'male') {
      const beardG = ctx.createRadialGradient(0.5 * W, 0.790 * H, 10 * S, 0.5 * W, 0.790 * H, 92 * S);
      beardG.addColorStop(0, 'rgba(76, 62, 56, 0.16)');
      beardG.addColorStop(0.65, 'rgba(84, 70, 64, 0.08)');
      beardG.addColorStop(1, 'rgba(78, 66, 62, 0)');
      ctx.fillStyle = beardG;
      ctx.beginPath();
      ctx.ellipse(0.5 * W, 0.792 * H, 88 * S, 34 * S, 0, 0, Math.PI * 2);
      ctx.fill();
      const mustG = ctx.createRadialGradient(0.5 * W, 0.714 * H, 4 * S, 0.5 * W, 0.714 * H, 48 * S);
      mustG.addColorStop(0, 'rgba(68, 56, 52, 0.20)');
      mustG.addColorStop(1, 'rgba(68, 56, 52, 0)');
      ctx.fillStyle = mustG;
      ctx.beginPath();
      ctx.ellipse(0.5 * W, 0.714 * H, 46 * S, 11 * S, 0, 0, Math.PI * 2);
      ctx.fill();
      const rngB = mulberry32(9021);
      ctx.fillStyle = 'rgba(66, 54, 48, 0.20)';
      for (let i = 0; i < 180; i++) {
        const a = rngB() * Math.PI * 2;
        const r = Math.sqrt(rngB());
        ctx.fillRect(0.5 * W + Math.cos(a) * r * 74 * S, 0.792 * H + Math.sin(a) * r * 24 * S, 1.8 * S, 2.2 * S);
      }
      for (let i = 0; i < 48; i++) {
        ctx.fillRect((0.456 + rngB() * 0.088) * W, (0.708 + rngB() * 0.012) * H, 1.6 * S, 1.8 * S);
      }
    } else {
      for (const side of [-1, 1]) {
        const ex = (0.5 + side * 0.205) * W;
        const ey = 0.542 * H;
        const eg = ctx.createRadialGradient(ex, ey, 4 * S, ex, ey, 44 * S);
        eg.addColorStop(0, 'rgba(152, 82, 96, 0.26)');
        eg.addColorStop(1, 'rgba(152, 82, 96, 0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.ellipse(ex, ey, 42 * S, 16 * S, side * -0.18, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (ageStage === 'senior') {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(142, 90, 72, 0.42)';
    ctx.lineWidth = 2.6 * S;
    for (const side of [-1, 1]) {
      const ox = (0.5 + side * 0.236) * W;
      const oy = 0.566 * H;
      for (const [dy0, dy1, len] of [[-5, -16, 36], [3, 2, 34], [11, 20, 30]]) {
        ctx.beginPath();
        ctx.moveTo(ox, oy + dy0 * S);
        ctx.quadraticCurveTo(ox + side * (len * 0.55) * S, oy + (dy0 + dy1) * 0.5 * S, ox + side * len * S, oy + dy1 * S);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(150, 98, 82, 0.28)';
      ctx.lineWidth = 2.2 * S;
      ctx.beginPath();
      ctx.moveTo((0.5 + side * 0.125) * W, 0.602 * H);
      ctx.quadraticCurveTo((0.5 + side * 0.185) * W, 0.614 * H, (0.5 + side * 0.238) * W, 0.598 * H);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(142, 90, 72, 0.42)';
      ctx.lineWidth = 2.6 * S;
    }
    ctx.strokeStyle = 'rgba(144, 90, 72, 0.40)';
    ctx.lineWidth = 3.0 * S;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo((0.5 + side * 0.064) * W, 0.660 * H);
      ctx.quadraticCurveTo((0.5 + side * 0.098) * W, 0.706 * H, (0.5 + side * 0.104) * W, 0.752 * H);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 96, 78, 0.26)';
    ctx.lineWidth = 2.2 * S;
    for (const fy of [0.442, 0.466]) {
      ctx.beginPath();
      ctx.moveTo(0.37 * W, fy * H);
      ctx.quadraticCurveTo(0.50 * W, (fy - 0.008) * H, 0.63 * W, fy * H);
      ctx.stroke();
    }
    if (gender === 'male') {
      const rngS = mulberry32(7712);
      ctx.fillStyle = 'rgba(225, 228, 236, 0.42)';
      for (let i = 0; i < 120; i++) {
        const a = rngS() * Math.PI * 2;
        const r = Math.sqrt(rngS());
        ctx.fillRect(0.5 * W + Math.cos(a) * r * 66 * S, 0.790 * H + Math.sin(a) * r * 20 * S, 2.0 * S, 2.6 * S);
      }
    }
    ctx.restore();
  }

  // (d2) CR-0032：3A 偶像級「虹膜呼應眼影」＋鼻樑／下巴柔光雕塑（依照片瞳色客製，增加近景精緻度）
  const eyeHex = pal?.eyeColor || pal?.iris || '#f09e18';
  const shadowTint = mixHex(eyeHex, '#b86a78', 0.58);
  const shadowStrength = gender === 'male' ? 0.10 : ageStage === 'kitten' ? 0.10 : ageStage === 'middle' ? 0.17 : ageStage === 'senior' ? 0.12 : 0.16;
  ctx.save();
  for (const side of [-1, 1]) {
    const ecx = (0.5 + side * 0.185) * W, ecy = 0.530 * H;
    ctx.save();
    ctx.translate(ecx, ecy);
    ctx.rotate(side * 0.16);
    const sg = ctx.createRadialGradient(0, 0, 6 * S, 0, 0, 92 * S);
    sg.addColorStop(0.0, rgba(shadowTint, shadowStrength));
    sg.addColorStop(0.52, rgba(shadowTint, shadowStrength * 0.72));
    sg.addColorStop(1.0, rgba(shadowTint, 0));
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(side * 14 * S, 0, 78 * S, 29 * S, 0, 0, Math.PI * 2);
    ctx.fill();
    // 眼尾細緻暖棕眼線暈染
    ctx.strokeStyle = rgba(mixHex(shadowTint, '#4a2a2e', 0.45), shadowStrength * 1.25);
    ctx.lineWidth = 2.2 * S; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 30 * S, 2 * S);
    ctx.quadraticCurveTo(side * 66 * S, -4 * S, side * 92 * S, -15 * S);
    ctx.stroke();
    ctx.restore();
  }
  // 鼻樑高光（極淡珍珠光，增加中庭立體）
  const bridge = ctx.createLinearGradient(0, 0.54 * H, 0, 0.645 * H);
  bridge.addColorStop(0.0, 'rgba(255,250,244,0)');
  bridge.addColorStop(0.45, 'rgba(255,250,244,0.16)');
  bridge.addColorStop(1.0, 'rgba(255,250,244,0)');
  ctx.fillStyle = bridge;
  ctx.beginPath();
  ctx.ellipse(0.5 * W, 0.592 * H, 5.5 * S, 44 * S, 0, 0, Math.PI * 2);
  ctx.fill();
  // 下巴柔光
  const chinHi = ctx.createRadialGradient(0.5 * W, 0.800 * H, 2 * S, 0.5 * W, 0.800 * H, 30 * S);
  chinHi.addColorStop(0, 'rgba(255, 246, 240, 0.14)');
  chinHi.addColorStop(1, 'rgba(255, 246, 240, 0)');
  ctx.fillStyle = chinHi;
  ctx.beginPath();
  ctx.ellipse(0.5 * W, 0.800 * H, 28 * S, 13 * S, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // (e) 3A 精緻水潤唇彩（上唇內影＋珊瑚玫瑰漸層＋下唇晶透水光點）
  const lipAlpha = ageStage === 'middle' && gender === 'female' ? 0.52 : gender === 'male' ? 0.24 : 0.40;
  const lg = ctx.createRadialGradient(0.5 * W, 0.734 * H, 2 * S, 0.5 * W, 0.734 * H, 34 * S);
  lg.addColorStop(0, 'rgba(228, 98, 114, ' + lipAlpha.toFixed(2) + ')');
  lg.addColorStop(0.62, 'rgba(236, 122, 130, ' + (lipAlpha * 0.45).toFixed(2) + ')');
  lg.addColorStop(1, 'rgba(236, 122, 130, 0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.ellipse(0.5 * W, 0.734 * H, 35 * S, 15 * S, 0, 0, Math.PI * 2);
  ctx.fill();

  // 下唇水光高光（女生與幼童晶瑩微亮）
  if (gender !== 'male') {
    const lipHi = ctx.createRadialGradient(0.506 * W, 0.740 * H, 1 * S, 0.506 * W, 0.740 * H, 12 * S);
    lipHi.addColorStop(0, 'rgba(255, 248, 250, 0.56)');
    lipHi.addColorStop(1, 'rgba(255, 248, 250, 0)');
    ctx.fillStyle = lipHi;
    ctx.beginPath();
    ctx.ellipse(0.506 * W, 0.740 * H, 13 * S, 4.5 * S, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return toCanvasTex(c, origTex);
}

// =========================================================================
// 3. 真實貓咪花紋烘焙至 3D 頭髮與貓耳 UV（512x1024 Hair_01 + Hair_02）
// =========================================================================
export function bakePatternedHair(origTex, pal) {
  const W = 1024, H = 2048;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const pattern = pal.patternType || 'solid';
  const primary = pal.primaryColor || pal.hair || '#f39836';
  const secondary = pal.secondaryColor || pal.hairShade || '#b95111';
  const accent = pal.accentColor || '#fff2dc';
  const rng = mulberry32(pattern === 'tortoiseshell' ? 101 : pattern === 'tabby' ? 202 : pattern === 'tuxedo' ? 303 : 404);

  // 基底毛色（含髮根深、中段亮、髮尾微漸層）
  const gRoot = ctx.createLinearGradient(0, 0, 0, H);
  gRoot.addColorStop(0.0, shiftHex(primary, -0.10, 0.04));
  gRoot.addColorStop(0.32, primary);
  gRoot.addColorStop(0.75, shiftHex(primary, 0.04, 0.02));
  gRoot.addColorStop(1.0, shiftHex(primary, -0.05, 0));
  ctx.fillStyle = gRoot;
  ctx.fillRect(0, 0, W, H);

  // CR-0032：真實貓照毛色拓撲直接投影（照片生成的貓人）→ 不再套用通用條紋，避免每隻橘貓都長一樣的「瓦楞紙橫紋」
  const photoCoat = !!(pal?.catDna?.coatMap?.rgba);
  if (photoCoat) _paintPhotoCoatHair(ctx, W, H, pal);

  if (!photoCoat) {
  if (pattern === 'tortoiseshell') {
    // 玳瑁斑駁：深棕黑底＋自然有機焦糖金橘／蜂蜜色塊交織（沿髮絲方向拉長，極像真實玳瑁貓！）
    for (let i = 0; i < 42; i++) {
      const cx = rng() * W;
      const cy = (0.06 + rng() * 0.88) * H;
      const rx = 28 + rng() * 68;
      const ry = 70 + rng() * 190;
      const col = i % 3 === 0 ? accent : secondary;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rx, ry));
      g.addColorStop(0, rgba(col, 0.88));
      g.addColorStop(0.55, rgba(col, 0.55));
      g.addColorStop(1, rgba(col, 0));
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((rng() - 0.5) * 0.25);
      ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(rx, ry), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // 細長焦糖挑染髮絲
    for (let i = 0; i < 55; i++) {
      const x = rng() * W;
      ctx.strokeStyle = i % 2 === 0 ? rgba(secondary, 0.55) : rgba(accent, 0.35);
      ctx.lineWidth = 2 + rng() * 6;
      ctx.beginPath();
      ctx.moveTo(x, rng() * H * 0.35);
      ctx.bezierCurveTo(x + (rng() - 0.5) * 24, H * 0.45, x + (rng() - 0.5) * 24, H * 0.72, x, H);
      ctx.stroke();
    }
  } else if (pattern === 'tuxedo') {
    // 賓士黑白撞色：絲滑烏黑＋冷銀藍高光＋雪白挑染髮束與雪白髮尾漸層
    // 絲滑深藍黑光澤底
    const gTux = ctx.createLinearGradient(0, 0, 0, H);
    gTux.addColorStop(0.0, '#131620');
    gTux.addColorStop(0.55, primary);
    gTux.addColorStop(0.78, '#282d3e');
    gTux.addColorStop(0.92, '#dfe6f5');
    gTux.addColorStop(1.0, secondary);
    ctx.fillStyle = gTux;
    ctx.fillRect(0, 0, W, H);

    // 俐落雪白撞色挑染束（讓正面瀏海與雙馬尾都帶賓士貓辨識度！）
    const streaks = [0.16, 0.34, 0.52, 0.74, 0.88];
    for (const sx of streaks) {
      const x = sx * W;
      const w = 14 + rng() * 18;
      const gS = ctx.createLinearGradient(0, H * 0.46, 0, H);
      gS.addColorStop(0, 'rgba(244,246,252,0)');
      gS.addColorStop(0.35, 'rgba(244,246,252,0.58)');
      gS.addColorStop(0.85, 'rgba(250,252,255,0.92)');
      gS.addColorStop(1, 'rgba(255,255,255,0.98)');
      ctx.fillStyle = gS;
      ctx.fillRect(x - w / 2, H * 0.46, w, H * 0.54);
    }
  } else if (pattern === 'tabby') {
    // 橘白虎斑：亮暖橘金底＋清晰深橘虎斑橫向／人字紋條紋＋奶油白挑染與尾端漸層
    const gTab = ctx.createLinearGradient(0, 0, 0, H);
    gTab.addColorStop(0.0, shiftHex(primary, -0.06, 0.05));
    gTab.addColorStop(0.58, primary);
    gTab.addColorStop(0.88, mixHex(primary, accent, 0.45));
    gTab.addColorStop(1.0, accent);
    ctx.fillStyle = gTab;
    ctx.fillRect(0, 0, W, H);

    // CR-0032：改為「縱向絲束虎斑挑染＋少數有機短斑」，移除規則橫向條紋（原横紋在 3D 髮束上會像瓦楞紙／肋骨）
    for (let i = 0; i < 46; i++) {
      const x = rng() * W;
      const y0 = (0.08 + rng() * 0.58) * H;
      const len = (0.10 + rng() * 0.22) * H;
      const bw = 4 + rng() * 11;
      const gS = ctx.createLinearGradient(x, y0, x, y0 + len);
      gS.addColorStop(0, rgba(secondary, 0));
      gS.addColorStop(0.28, rgba(secondary, 0.20 + rng() * 0.16));
      gS.addColorStop(0.72, rgba(secondary, 0.16 + rng() * 0.12));
      gS.addColorStop(1, rgba(secondary, 0));
      ctx.strokeStyle = gS;
      ctx.lineWidth = bw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.bezierCurveTo(x + (rng() - 0.5) * 34, y0 + len * 0.35, x + (rng() - 0.5) * 34, y0 + len * 0.7, x + (rng() - 0.5) * 22, y0 + len);
      ctx.stroke();
    }
    // 額頭 M 字虎斑：只在髮根附近點綴 4 道柔短斜紋，不做整圈橫帶
    for (let i = 0; i < 4; i++) {
      const x = (0.32 + i * 0.12) * W;
      const y0 = 0.035 * H, y1 = (0.12 + (i % 2) * 0.025) * H;
      const gM = ctx.createLinearGradient(x, y0, x, y1);
      gM.addColorStop(0, rgba(secondary, 0.34));
      gM.addColorStop(1, rgba(secondary, 0));
      ctx.strokeStyle = gM; ctx.lineWidth = 15; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + (i < 2 ? -16 : 16), y1); ctx.stroke();
    }
    // 奶油白額頭／髮絲提亮挑染（縱向）
    for (let i = 0; i < 26; i++) {
      const x = rng() * W;
      const y0 = (0.25 + rng() * 0.38) * H;
      ctx.strokeStyle = rgba(accent, 0.16 + rng() * 0.22);
      ctx.lineWidth = 4 + rng() * 7; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.quadraticCurveTo(x + (rng() - 0.5) * 22, y0 + (H - y0) * 0.5, x + (rng() - 0.5) * 18, H);
      ctx.stroke();
    }
  } else if (pattern === 'calico') {
    // 三花：奶油白底＋大塊有機暖橘與烏黑斑塊
    ctx.fillStyle = '#fbf5eb';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 18; i++) {
      const cx = rng() * W, cy = rng() * H;
      const rx = 50 + rng() * 90, ry = 90 + rng() * 180;
      const col = i % 2 === 0 ? secondary : accent;
      const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(rx, ry));
      g.addColorStop(0, rgba(col, 0.92));
      g.addColorStop(0.68, rgba(col, 0.72));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'point') {
    // 暹羅／布偶重點色：淺奶油象牙底＋髮尾與耳緣深可可漸層
    const gPt = ctx.createLinearGradient(0, 0, 0, H);
    gPt.addColorStop(0.0, primary);
    gPt.addColorStop(0.56, primary);
    gPt.addColorStop(0.80, mixHex(primary, secondary, 0.55));
    gPt.addColorStop(1.0, secondary);
    ctx.fillStyle = gPt;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 18; i++) {
      const x = rng() * W;
      ctx.strokeStyle = rgba(secondary, 0.32);
      ctx.lineWidth = 4 + rng() * 8;
      ctx.beginPath(); ctx.moveTo(x, H * 0.58); ctx.lineTo(x + (rng() - 0.5) * 14, H); ctx.stroke();
    }
  } else if (pattern === 'blue_gray') {
    // 藍貓／銀灰英短：絲絨藍灰底＋銀白冷光挑染
    const gBg = ctx.createLinearGradient(0, 0, 0, H);
    gBg.addColorStop(0.0, shiftHex(primary, -0.09, 0.02));
    gBg.addColorStop(0.45, primary);
    gBg.addColorStop(0.85, mixHex(primary, accent, 0.35));
    gBg.addColorStop(1.0, shiftHex(primary, -0.06, 0.01));
    ctx.fillStyle = gBg;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 24; i++) {
      const x = rng() * W;
      ctx.strokeStyle = rgba(accent, 0.35);
      ctx.lineWidth = 3 + rng() * 5;
      ctx.beginPath(); ctx.moveTo(x, H * 0.15); ctx.lineTo(x + (rng() - 0.5) * 10, H * 0.92); ctx.stroke();
    }
  } else if (pattern === 'white') {
    // 純白仙氣貓：珠光雪白＋淡淡銀藍柔影
    const gWh = ctx.createLinearGradient(0, 0, 0, H);
    gWh.addColorStop(0.0, '#e9edf5');
    gWh.addColorStop(0.35, '#f7f9fc');
    gWh.addColorStop(0.80, '#ffffff');
    gWh.addColorStop(1.0, '#ebeef6');
    ctx.fillStyle = gWh;
    ctx.fillRect(0, 0, W, H);
  } else if (pattern === 'black') {
    // 曜石黑貓：深藍黑絲緞＋冷藍光澤髮絲
    const gBl = ctx.createLinearGradient(0, 0, 0, H);
    gBl.addColorStop(0.0, '#10121a');
    gBl.addColorStop(0.50, primary);
    gBl.addColorStop(1.0, '#22283a');
    ctx.fillStyle = gBl;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 22; i++) {
      const x = rng() * W;
      ctx.strokeStyle = rgba(accent, 0.22);
      ctx.lineWidth = 2 + rng() * 4;
      ctx.beginPath(); ctx.moveTo(x, H * 0.22); ctx.lineTo(x, H * 0.85); ctx.stroke();
    }
  } else if (pattern === 'bicolor') {
    // 雙色撞色：主毛色＋大片雪白瀏海挑染與雪白髮尾
    const gBi = ctx.createLinearGradient(0, 0, 0, H);
    gBi.addColorStop(0.0, shiftHex(primary, -0.06, 0.02));
    gBi.addColorStop(0.62, primary);
    gBi.addColorStop(0.88, '#eef1f8');
    gBi.addColorStop(1.0, secondary);
    ctx.fillStyle = gBi;
    ctx.fillRect(0, 0, W, H);
    const streaks = [0.18, 0.42, 0.68, 0.86];
    for (const sx of streaks) {
      const x = sx * W;
      ctx.fillStyle = 'rgba(248,250,255,0.72)';
      ctx.fillRect(x - 16, H * 0.42, 32, H * 0.58);
    }
  } else if (pattern === 'spotted') {
    // CR-0025：乳牛斑／豹紋斑點底色＋鮮明有機圓斑塊
    ctx.fillStyle = pal.whiteRatio > 0.35 ? '#faf8f4' : primary;
    ctx.fillRect(0, 0, W, H);
    const spotCol = pal.whiteRatio > 0.35 ? primary : secondary;
    const spotRBase = (pal.catDna?.avgSpotRadius || 0.09) * W;
    for (let i = 0; i < 24; i++) {
      const cx = rng() * W, cy = (0.05 + rng() * 0.90) * H;
      const rx = spotRBase * (0.65 + rng() * 0.95);
      const ry = rx * (1.25 + rng() * 0.85);
      const gg = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rx, ry));
      gg.addColorStop(0, rgba(spotCol, 0.92));
      gg.addColorStop(0.68, rgba(spotCol, 0.72));
      gg.addColorStop(1, rgba(spotCol, 0));
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((rng() - 0.5) * 0.5);
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  } // end !photoCoat

  // CR-0025：把照片真實蒸餾出的「左右不對稱分區色」與「真實空間斑塊（patches）」直接烘焙進頭髮 UV！
  // CR-0032：照片拓撲模式已直接投影真實毛色分布，不再重複疊加通用色塊，避免二次模糊。
  const dna = pal.catDna;
  if (dna && !photoCoat) {
    if ((dna.asymmetry || 0) >= 0.16 && dna.leftHairColor && dna.rightHairColor) {
      const gAsym = ctx.createLinearGradient(0, 0, W, 0);
      gAsym.addColorStop(0.0, rgba(dna.leftHairColor, 0.42));
      gAsym.addColorStop(0.45, rgba(dna.leftHairColor, 0.08));
      gAsym.addColorStop(0.55, rgba(dna.rightHairColor, 0.08));
      gAsym.addColorStop(1.0, rgba(dna.rightHairColor, 0.42));
      ctx.fillStyle = gAsym;
      ctx.fillRect(0, 0, W, H * 0.85);
    }
    if (Array.isArray(dna.patches) && dna.patches.length > 0) {
      for (const p of dna.patches) {
        const px = p.x * W;
        const py = (0.08 + p.y * 0.82) * H;
        const rx = Math.max(20, p.r * W * 1.15);
        const ry = p.shape === 'stripe' ? rx * 0.55 : rx * 1.75;
        const alpha = Math.min(0.84, 0.34 + (p.contrast || 0.5) * 0.46);
        const gp = ctx.createRadialGradient(px, py, 3, px, py, Math.max(rx, ry));
        gp.addColorStop(0.0, rgba(p.color, alpha));
        gp.addColorStop(0.60, rgba(p.color, alpha * 0.58));
        gp.addColorStop(1.0, rgba(p.color, 0));
        ctx.save();
        ctx.translate(px, py);
        ctx.fillStyle = gp;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // 疊加細緻髮絲筆觸（乘上正規化後的原髮絲紋理）
  const lumaCanvas = extractLumaMap(origTex, W, H, 0.74, 1.04, 0.72);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(lumaCanvas, 0, 0);
  ctx.restore();

  // CR-0028：3A 動漫絲綢層次髮絲筆觸（240 束明暗細絲＋髮根深邃層次）
  ctx.save();
  const rngSilk = mulberry32(31415);
  for (let i = 0; i < 240; i++) {
    const sx = rngSilk() * W;
    const isLight = i % 3 === 0;
    ctx.strokeStyle = isLight ? 'rgba(255, 250, 242, 0.065)' : 'rgba(22, 16, 28, 0.055)';
    ctx.lineWidth = isLight ? (1.0 + rngSilk() * 2.0) : (1.2 + rngSilk() * 2.6);
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.bezierCurveTo(sx + (rngSilk() - 0.5) * 28, H * 0.35, sx + (rngSilk() - 0.5) * 28, H * 0.70, sx, H);
    ctx.stroke();
  }
  const gRootDepth = ctx.createLinearGradient(0, 0, 0, H * 0.22);
  gRootDepth.addColorStop(0, 'rgba(16, 12, 24, 0.22)');
  gRootDepth.addColorStop(1, 'rgba(16, 12, 24, 0)');
  ctx.fillStyle = gRootDepth;
  ctx.fillRect(0, 0, W, H * 0.22);
  ctx.restore();

  // CR-0028：3A 雙層動漫天使光環（主柔光帶＋銳利次絲光帶）
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const fluff = pal.catDna?.fluffiness ?? 0.5;
  const haloY = 0.365 * H;
  const haloHalf = Math.round((44 + fluff * 58) * (H / 1024));
  const haloOp = fluff > 0.65 ? 0.38 : fluff < 0.38 ? 0.60 : 0.48;
  const gHalo = ctx.createLinearGradient(0, haloY - haloHalf, 0, haloY + haloHalf);
  gHalo.addColorStop(0, 'rgba(255,255,255,0)');
  gHalo.addColorStop(0.38, pattern === 'tuxedo' ? 'rgba(190,214,255,' + (haloOp * 0.72).toFixed(2) + ')' : 'rgba(255,244,222,' + (haloOp * 0.72).toFixed(2) + ')');
  gHalo.addColorStop(0.50, pattern === 'tuxedo' ? 'rgba(232,242,255,' + haloOp.toFixed(2) + ')' : 'rgba(255,252,240,' + haloOp.toFixed(2) + ')');
  gHalo.addColorStop(0.64, 'rgba(255,255,255,0)');
  gHalo.addColorStop(0.76, pattern === 'tuxedo' ? 'rgba(206,226,255,' + (haloOp * 0.45).toFixed(2) + ')' : 'rgba(255,246,226,' + (haloOp * 0.45).toFixed(2) + ')');
  gHalo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gHalo;
  ctx.fillRect(0, haloY - haloHalf, W, haloHalf * 2);
  ctx.restore();

  // CR-0026：老年銀白／花白毛髮挑染（在貓原毛色與花紋上自然疊加銀白髮絲與鬢角白霜，一眼辨識長輩貓！）
  const hairAge = pal.catDna?.ageStage || 'young';
  if (hairAge === 'senior') {
    ctx.save();
    // 髮根與髮尾柔銀白漸層（保留中段真實貓咪花紋！）
    const gSilver = ctx.createLinearGradient(0, 0, 0, H);
    gSilver.addColorStop(0.0, 'rgba(236, 240, 248, 0.62)');
    gSilver.addColorStop(0.28, 'rgba(232, 236, 245, 0.28)');
    gSilver.addColorStop(0.68, 'rgba(232, 236, 245, 0.22)');
    gSilver.addColorStop(1.0, 'rgba(244, 247, 252, 0.56)');
    ctx.fillStyle = gSilver;
    ctx.fillRect(0, 0, W, H);

    // 細緻交織銀白挑染髮絲
    const rngAg = mulberry32(6565);
    for (let i = 0; i < 95; i++) {
      const sx = rngAg() * W;
      const w = 2 + rngAg() * 7;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(248, 250, 255, 0.72)' : 'rgba(222, 228, 238, 0.52)';
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(sx, rngAg() * H * 0.22);
      ctx.bezierCurveTo(sx + (rngAg() - 0.5) * 18, H * 0.42, sx + (rngAg() - 0.5) * 18, H * 0.72, sx, H);
      ctx.stroke();
    }
    ctx.restore();
  } else if (hairAge === 'middle') {
    // 中年髮絲微帶沉穩光澤層次
    ctx.save();
    const gMid = ctx.createLinearGradient(0, 0, 0, H * 0.35);
    gMid.addColorStop(0, 'rgba(20, 22, 34, 0.14)');
    gMid.addColorStop(1, 'rgba(20, 22, 34, 0)');
    ctx.fillStyle = gMid;
    ctx.fillRect(0, 0, W, H * 0.35);
    ctx.restore();
  }
  ctx.save();
  ctx.restore();

  return toCanvasTex(c, origTex);
}

// 貓耳內耳／副髮色貼圖（Hair_00_HAIR_02）：柔粉奶油內耳漸層，讓貓耳可愛立體
export function bakeCatInnerEar(origTex, pal) {
  const W = 512, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const topCol = pal.patternType === 'tuxedo' ? '#f7e3e8' : pal.patternType === 'tabby' ? '#ffe9df' : '#f7dfd6';
  const midCol = '#f4b8c0';
  const tipCol = shiftHex(pal.primaryColor || '#a66b3f', 0.15, -0.05);

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, topCol);
  g.addColorStop(0.52, midCol);
  g.addColorStop(1, tipCol);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const luma = extractLumaMap(origTex, W, H, 0.80, 1.0, 0.85);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(luma, 0, 0);
  ctx.restore();

  return toCanvasTex(c, origTex);
}

// =========================================================================
// 4. 高訂歐風千金洋裝 UV 烘焙（2048x2048 HairSample_Female Tops_01）
// 實測精準 UV：
//   左／右膨袖：u=[0..0.255] & [0.745..1.0], v=[0.04..0.52]（袖口 v=[0.43..0.52]）
//   胸前主身：u=[0.37..0.63], v=[0.22..0.52]（領口 v=[0.22..0.33]，腰封 v=[0.46..0.52]）
//   後背主身：u=[0.255..0.37] & [0.63..0.745], v=[0.26..0.52]
//   完整裙擺：u=[0.0..1.0], v=[0.52..0.98]（裙襬蕾絲金邊 v=[0.87..0.98]）
// =========================================================================

// CR-0027：6 大高訂服裝布料與時尚圖案烘焙引擎（零睡衣感、零廉價感）
function drawCoutureFabric(ctx, W, H, o, region = null) {
  const style = o?.fabricStyle || 'academy';
  const main = o?.main || '#2a1d2e';
  const shade = o?.shade || '#160e1a';
  const trim = o?.trim || '#ecc672';
  const ribbon = o?.ribbon || '#a82442';
  const collar = o?.collar || '#fffbf4';
  const plaidA = o?.plaidA || shiftHex(main, 0.10, 0.04);
  const plaidB = o?.plaidB || trim;

  const rx = region ? region.x : 0;
  const ry = region ? region.y : 0;
  const rw = region ? region.w : W;
  const rh = region ? region.h : H;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  if (style === 'tartan_knit') {
    // 英倫焦糖蘇格蘭格紋＋暖秋粗針織肌理
    const step = Math.max(48, Math.round(W * 0.065));
    ctx.fillStyle = rgba(plaidA, 0.42);
    for (let x = rx; x < rx + rw; x += step) ctx.fillRect(x, ry, step * 0.36, rh);
    for (let y = ry; y < ry + rh; y += step) ctx.fillRect(rx, y, rw, step * 0.36);
    ctx.fillStyle = rgba(shade, 0.28);
    for (let x = rx + step * 0.45; x < rx + rw; x += step) ctx.fillRect(x, ry, step * 0.14, rh);
    for (let y = ry + step * 0.45; y < ry + rh; y += step) ctx.fillRect(rx, y, rw, step * 0.14);
    ctx.fillStyle = rgba(plaidB, 0.62);
    for (let x = rx + step * 0.16; x < rx + rw; x += step) ctx.fillRect(x, ry, Math.max(3, step * 0.05), rh);
    for (let y = ry + step * 0.16; y < ry + rh; y += step) ctx.fillRect(rx, y, rw, Math.max(3, step * 0.05));
    ctx.fillStyle = rgba(collar, 0.16);
    for (let y = ry; y < ry + rh; y += 16) ctx.fillRect(rx, y, rw, 3);
  } else if (style === 'satin_lace') {
    // 法式奶油絲緞珠光漸層＋細緻菱格暗紋
    const g = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
    g.addColorStop(0.0, rgba(collar, 0.28));
    g.addColorStop(0.35, rgba(main, 0.05));
    g.addColorStop(0.65, rgba(collar, 0.22));
    g.addColorStop(1.0, rgba(shade, 0.20));
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = rgba(collar, 0.26);
    ctx.lineWidth = Math.max(2, Math.round(W * 0.002));
    const step = Math.max(44, Math.round(W * 0.055));
    for (let i = -rh; i < rw + rh; i += step) {
      ctx.beginPath(); ctx.moveTo(rx + i, ry); ctx.lineTo(rx + i + rh, ry + rh); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(rx + i + rh, ry); ctx.lineTo(rx + i, ry + rh); ctx.stroke();
    }
  } else if (style === 'street_block') {
    // 東京潮酷機能拼色：對比燕麥白肩袖區塊＋貓瞳亮色幾何機能飾條
    ctx.fillStyle = rgba(collar, 0.90);
    ctx.fillRect(rx, ry, rw, rh * 0.24);
    ctx.fillStyle = rgba(trim, 0.92);
    ctx.fillRect(rx, ry + rh * 0.235, rw, Math.max(10, rh * 0.022));
    ctx.fillStyle = rgba(ribbon, 0.85);
    ctx.fillRect(rx, ry + rh * 0.265, rw, Math.max(6, rh * 0.010));
    // 潮流斜紋機能區塊
    ctx.fillStyle = rgba(collar, 0.14);
    for (let i = -rh; i < rw + rh; i += Math.max(96, Math.round(W * 0.11))) {
      ctx.beginPath();
      ctx.moveTo(rx + i, ry + rh * 0.55);
      ctx.lineTo(rx + i + 34, ry + rh * 0.55);
      ctx.lineTo(rx + i - 18, ry + rh);
      ctx.lineTo(rx + i - 52, ry + rh);
      ctx.closePath();
      ctx.fill();
    }
  } else if (style === 'tweed') {
    // 復古英倫人字呢（Herringbone Tweed）高訂毛呢織紋
    const colW = Math.max(18, Math.round(W * 0.016));
    const stepY = Math.max(16, Math.round(W * 0.014));
    ctx.strokeStyle = rgba(collar, 0.16);
    ctx.lineWidth = Math.max(2, Math.round(W * 0.0022));
    for (let cx = rx; cx < rx + rw; cx += colW * 2) {
      for (let cy = ry; cy < ry + rh; cy += stepY) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + stepY * 0.5);
        ctx.lineTo(cx + colW, cy);
        ctx.lineTo(cx + colW * 2, cy + stepY * 0.5);
        ctx.stroke();
      }
    }
    ctx.fillStyle = rgba(trim, 0.16);
    for (let y = ry; y < ry + rh; y += stepY * 3) {
      for (let x = rx + ((y / stepY) % 2) * colW; x < rx + rw; x += colW * 4) {
        ctx.fillRect(x, y, 4, 4);
      }
    }
  } else if (style === 'sailor') {
    // 萌趣水手領清新學院：雪白雙線水手飾邊＋清新亮色滾邊
    ctx.fillStyle = rgba(collar, 0.92);
    ctx.fillRect(rx, ry + rh * 0.86, rw, Math.max(8, rh * 0.016));
    ctx.fillRect(rx, ry + rh * 0.895, rw, Math.max(5, rh * 0.010));
    ctx.fillStyle = rgba(plaidB, 0.50);
    ctx.fillRect(rx, ry + rh * 0.915, rw, Math.max(4, rh * 0.008));
  } else {
    // 貴族學院斜紋毛呢
    ctx.fillStyle = rgba(shade, 0.22);
    for (let y = ry; y < ry + rh; y += 18) ctx.fillRect(rx, y, rw, 5);
  }
  ctx.restore();
}

export function bakeDressOutfit(origTex, pal) {
  const W = 2048, H = 2048;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const o = pal.outfit || CAT_PRESETS.orange.outfit;
  const main = o.main || pal.tops || '#263c68';
  const shade = o.shade || shiftHex(main, -0.14, 0.04);
  const trim = o.trim || '#ecc773';
  const collar = o.collar || '#fff8ec';
  const ribbon = o.ribbon || '#b5374a';
  const plaidA = o.plaidA || shade;
  const plaidB = o.plaidB || trim;

  // 1) 全底主布料＋CR-0027 高訂布料主題織紋
  ctx.fillStyle = main;
  ctx.fillRect(0, 0, W, H);
  drawCoutureFabric(ctx, W, H, o);

  // 2) 對比色奶油白／絲緞膨袖（上段優雅象牙白＋下段主色袖口配金線蕾絲！）
  const drawSleeve = (x0, w) => {
    const gSl = ctx.createLinearGradient(0, 0.04 * H, 0, 0.44 * H);
    gSl.addColorStop(0, collar);
    gSl.addColorStop(0.85, mixHex(collar, '#e8dfd2', 0.35));
    gSl.addColorStop(1, mixHex(collar, main, 0.15));
    ctx.fillStyle = gSl;
    ctx.fillRect(x0, 0, w, 0.435 * H);

    // 袖口深主色束帶（v = 0.435..0.52）
    ctx.fillStyle = main;
    ctx.fillRect(x0, 0.435 * H, w, 0.085 * H);
    // 雙金線袖口滾邊
    ctx.fillStyle = trim;
    ctx.fillRect(x0, 0.438 * H, w, 0.010 * H);
    ctx.fillRect(x0, 0.495 * H, w, 0.008 * H);
    // 奶油白袖口蕾絲邊
    ctx.fillStyle = collar;
    ctx.fillRect(x0, 0.505 * H, w, 0.015 * H);
  };
  drawSleeve(0, 0.256 * W);
  drawSleeve(0.744 * W, 0.256 * W);

  // 3) 胸前優雅白襯衫領口／彼得潘蕾絲片（呼應白胸貓咪，絕不單調！）
  const bx0 = 0.37 * W, bx1 = 0.63 * W, bMid = 0.50 * W;
  // 優雅 U/V 型象牙白胸領片
  ctx.save();
  ctx.fillStyle = collar;
  ctx.beginPath();
  ctx.moveTo(0.415 * W, 0.21 * H);
  ctx.lineTo(0.585 * W, 0.21 * H);
  ctx.quadraticCurveTo(0.565 * W, 0.365 * H, bMid, 0.405 * H);
  ctx.quadraticCurveTo(0.435 * W, 0.365 * H, 0.415 * W, 0.21 * H);
  ctx.closePath();
  ctx.fill();
  // 金線勾勒領片邊緣
  ctx.strokeStyle = trim;
  ctx.lineWidth = 7;
  ctx.stroke();

  // 精緻蕾絲波浪緣
  ctx.fillStyle = collar;
  for (let t = 0.08; t <= 0.92; t += 0.07) {
    const px = (0.42 + t * 0.16) * W;
    const py = (0.23 + Math.sin(t * Math.PI) * 0.165) * H;
    ctx.beginPath();
    ctx.arc(px, py, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 胸前中央直排公主線金線＋3 顆珍珠金扣
  ctx.strokeStyle = rgba(trim, 0.78);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0.445 * W, 0.34 * H); ctx.lineTo(0.455 * W, 0.47 * H);
  ctx.moveTo(0.555 * W, 0.34 * H); ctx.lineTo(0.545 * W, 0.47 * H);
  ctx.stroke();

  for (let k = 0; k < 3; k++) {
    const py = (0.375 + k * 0.032) * H;
    ctx.fillStyle = trim;
    ctx.beginPath(); ctx.arc(bMid, py, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.beginPath(); ctx.arc(bMid - 2, py - 2, 4, 0, Math.PI * 2); ctx.fill();
  }

  // 領口立體絲絨蝴蝶結＋寶石金胸針（u=0.50, v=0.318）
  const bowY = 0.316 * H;
  ctx.save();
  // 緞帶垂尾
  ctx.fillStyle = ribbon;
  ctx.beginPath();
  ctx.moveTo(bMid - 10, bowY + 6); ctx.lineTo(bMid - 34, bowY + 76); ctx.lineTo(bMid - 12, bowY + 66); ctx.lineTo(bMid - 2, bowY + 12);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(bMid + 10, bowY + 6); ctx.lineTo(bMid + 34, bowY + 76); ctx.lineTo(bMid + 12, bowY + 66); ctx.lineTo(bMid + 2, bowY + 12);
  ctx.closePath(); ctx.fill();
  // 左右蝴蝶結耳
  ctx.beginPath(); ctx.ellipse(bMid - 36, bowY, 38, 22, -0.18, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(bMid + 36, bowY, 38, 22, 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = trim; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(bMid - 36, bowY, 35, 19, -0.18, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(bMid + 36, bowY, 35, 19, 0.18, 0, Math.PI * 2); ctx.stroke();
  // 寶石胸針中心
  ctx.fillStyle = trim;
  ctx.beginPath(); ctx.arc(bMid, bowY, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = pal.eyeColor || '#28c96b';
  ctx.beginPath(); ctx.arc(bMid, bowY, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(bMid - 3, bowY - 3, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // 4) 收腰絲絨緞帶腰封＋雙金線（v = 0.468..0.520）
  ctx.fillStyle = ribbon;
  ctx.fillRect(0.256 * W, 0.468 * H, 0.488 * W, 0.052 * H);
  ctx.fillStyle = trim;
  ctx.fillRect(0.256 * W, 0.468 * H, 0.488 * W, 0.008 * H);
  ctx.fillRect(0.256 * W, 0.512 * H, 0.488 * W, 0.008 * H);

  // 5) 完整裙擺高訂英倫格紋提花（v = 0.52..0.98）
  const sy0 = 0.52 * H, sh = 0.46 * H;
  ctx.fillStyle = main;
  ctx.fillRect(0, sy0, W, sh);

  // 精緻英倫學院格紋（深底交織＋細金線交錯，絕非睡衣直條紋！）
  const cell = 128;
  for (let x = 0; x < W; x += cell) {
    ctx.fillStyle = rgba(plaidA, 0.48);
    ctx.fillRect(x, sy0, cell * 0.45, sh);
    ctx.fillStyle = rgba(plaidB, 0.34);
    ctx.fillRect(x + cell * 0.20, sy0, 5, sh);
    ctx.fillStyle = rgba(collar, 0.16);
    ctx.fillRect(x + cell * 0.72, sy0, 3, sh);
  }
  for (let y = sy0; y < sy0 + sh; y += cell) {
    ctx.fillStyle = rgba(plaidA, 0.40);
    ctx.fillRect(0, y, W, cell * 0.40);
    ctx.fillStyle = rgba(plaidB, 0.32);
    ctx.fillRect(0, y + cell * 0.18, W, 5);
    ctx.fillStyle = rgba(collar, 0.14);
    ctx.fillRect(0, y + cell * 0.70, W, 3);
  }

  // 裙擺下緣豪華雙金線＋絲絨滾條＋奶油白蕾絲花邊（v = 0.87..0.98）
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0.872 * H, W, 0.056 * H);
  ctx.fillStyle = trim;
  ctx.fillRect(0, 0.872 * H, W, 0.011 * H);
  ctx.fillRect(0, 0.916 * H, W, 0.010 * H);
  // 細緻小菱形金紋
  for (let x = 16; x < W; x += 48) {
    ctx.fillStyle = rgba(trim, 0.78);
    ctx.beginPath();
    ctx.moveTo(x, 0.888 * H);
    ctx.lineTo(x + 12, 0.898 * H);
    ctx.lineTo(x, 0.908 * H);
    ctx.lineTo(x - 12, 0.898 * H);
    ctx.closePath();
    ctx.fill();
  }
  // 下擺奶油白蕾絲荷葉邊
  ctx.fillStyle = collar;
  ctx.fillRect(0, 0.928 * H, W, 0.052 * H);
  ctx.strokeStyle = rgba(trim, 0.45);
  ctx.lineWidth = 4;
  for (let x = 0; x < W; x += 36) {
    ctx.beginPath();
    ctx.arc(x + 18, 0.942 * H, 16, 0, Math.PI);
    ctx.stroke();
  }

  // 6) 保留原 3D 模型的真實布料褶皺陰影（multiply 疊合正規化亮度）
  const luma = extractLumaMap(origTex, W, H, 0.68, 1.04, 0.78);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(luma, 0, 0);
  ctx.restore();

  return toCanvasTex(c, origTex);
}

// =========================================================================
// 5. 學院紳士西裝＋緞帶領結＋格紋百褶裙 UV 烘焙（Base_Female）
// =========================================================================
export function bakeBlazerTops(origTex, pal) {
  const W = 2048, H = 2048;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const o = pal.outfit || CAT_PRESETS.binbin.outfit;
  const main = o.main || '#242734';
  const shade = o.shade || '#141620';
  const trim = o.trim || '#e6c575';
  const collar = o.collar || '#fbfcff';

  // 先填西裝基底＋CR-0027 高訂布料織紋
  ctx.fillStyle = main;
  ctx.fillRect(0, 0, W, H);
  drawCoutureFabric(ctx, W, H, o);

  // 1) 俐落雪白襯衫領口（精準鎖定 u=[0.335..0.665], v=[0.0..0.24]，避免肩縫露白）
  ctx.fillStyle = collar;
  ctx.fillRect(0.335 * W, 0, 0.33 * W, 0.24 * H);
  // 西裝袖子完整覆蓋肩部與袖管
  ctx.fillStyle = main;
  ctx.fillRect(0, 0, 0.335 * W, 0.39 * H);
  ctx.fillRect(0.665 * W, 0, 0.335 * W, 0.39 * H);
  // 袖口雙金線
  ctx.fillStyle = trim;
  ctx.fillRect(0.05 * W, 0.345 * H, 0.25 * W, 0.012 * H);
  ctx.fillRect(0.70 * W, 0.345 * H, 0.25 * W, 0.012 * H);

  // 胸前白襯衫 V 型露出區（u=[0.42..0.58], v=[0.20..0.48]）
  ctx.fillStyle = collar;
  ctx.beginPath();
  ctx.moveTo(0.415 * W, 0.20 * H);
  ctx.lineTo(0.585 * W, 0.20 * H);
  ctx.lineTo(0.50 * W, 0.485 * H);
  ctx.closePath();
  ctx.fill();

  // V 領雙重香檳金學院滾邊
  ctx.strokeStyle = trim;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(0.415 * W, 0.21 * H);
  ctx.lineTo(0.50 * W, 0.49 * H);
  ctx.lineTo(0.585 * W, 0.21 * H);
  ctx.stroke();

  // 襯衫中央珍珠扣
  for (let k = 0; k < 2; k++) {
    ctx.fillStyle = trim;
    ctx.beginPath(); ctx.arc(0.50 * W, (0.36 + k * 0.055) * H, 8, 0, Math.PI * 2); ctx.fill();
  }

  // 左胸皇家貓咪學院金徽章（u=0.615, v=0.56）
  const ex = 0.615 * W, ey = 0.56 * H;
  ctx.save();
  ctx.fillStyle = o.ribbon || '#9e213c';
  ctx.strokeStyle = trim;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(ex - 36, ey - 38);
  ctx.lineTo(ex + 36, ey - 38);
  ctx.lineTo(ex + 32, ey + 14);
  ctx.lineTo(ex, ey + 44);
  ctx.lineTo(ex - 32, ey + 14);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // 徽章內小貓耳星芒
  ctx.fillStyle = trim;
  ctx.beginPath(); ctx.arc(ex, ey + 2, 14, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // 外套下擺羅紋金邊（v = 0.88..0.93）
  ctx.fillStyle = shade;
  ctx.fillRect(0.06 * W, 0.875 * H, 0.88 * W, 0.065 * H);
  ctx.fillStyle = trim;
  ctx.fillRect(0.06 * W, 0.882 * H, 0.88 * W, 0.010 * H);
  ctx.fillRect(0.06 * W, 0.916 * H, 0.88 * W, 0.008 * H);

  // 疊合原布料褶皺
  const luma = extractLumaMap(origTex, W, H, 0.64, 1.05, 0.82);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(luma, 0, 0);
  ctx.restore();

  return toCanvasTex(c, origTex);
}

export function bakeBlazerTie(origTex, pal) {
  const W = 256, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const o = pal.outfit || CAT_PRESETS.binbin.outfit;
  const rib = o.ribbon || '#9e213c';
  const trim = o.trim || '#e6c575';

  ctx.fillStyle = rib;
  ctx.fillRect(0, 0, W, H);

  // 學院斜條紋金線
  ctx.strokeStyle = rgba(trim, 0.78);
  ctx.lineWidth = 6;
  for (let i = -H; i < W + H; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + H, H);
    ctx.stroke();
  }

  const luma = extractLumaMap(origTex, W, H, 0.68, 1.05, 0.85);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(luma, 0, 0);
  ctx.restore();

  return toCanvasTex(c, origTex);
}

export function bakeBlazerSkirt(origTex, pal) {
  const W = 1024, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const o = pal.outfit || CAT_PRESETS.binbin.outfit;
  const base = o.plaidA || '#8b1e36';
  const dark = o.shade || '#161822';
  const gold = o.plaidB || o.trim || '#e6c575';
  const white = o.collar || '#fbfcff';

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // 腰頭深色帶（v = 0.28..0.37）
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, W, 0.36 * H);
  ctx.fillStyle = gold;
  ctx.fillRect(0, 0.352 * H, W, 0.012 * H);

  // 經典蘇格蘭學院百褶格紋（v = 0.36..0.98）
  const stepX = 64, stepY = 56;
  for (let x = 0; x < W; x += stepX) {
    ctx.fillStyle = rgba(dark, 0.56);
    ctx.fillRect(x, 0.36 * H, stepX * 0.42, 0.64 * H);
    ctx.fillStyle = rgba(gold, 0.62);
    ctx.fillRect(x + stepX * 0.18, 0.36 * H, 3, 0.64 * H);
    ctx.fillStyle = rgba(white, 0.32);
    ctx.fillRect(x + stepX * 0.72, 0.36 * H, 2, 0.64 * H);
  }
  for (let y = 0.38 * H; y < H; y += stepY) {
    ctx.fillStyle = rgba(dark, 0.48);
    ctx.fillRect(0, y, W, stepY * 0.38);
    ctx.fillStyle = rgba(gold, 0.55);
    ctx.fillRect(0, y + stepY * 0.16, W, 3);
  }

  // 裙擺金線雙滾邊
  ctx.fillStyle = gold;
  ctx.fillRect(0, 0.915 * H, W, 0.016 * H);
  ctx.fillRect(0, 0.948 * H, W, 0.010 * H);

  const luma = extractLumaMap(origTex, W, H, 0.65, 1.05, 0.85);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(luma, 0, 0);
  ctx.restore();

  return toCanvasTex(c, origTex);
}

// =========================================================================
// 6. 精品皮革短靴／學院樂福鞋（512x512）
// =========================================================================
export function bakeShoes(origTex, pal) {
  const W = 512, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const o = pal.outfit || CAT_PRESETS.orange.outfit;
  const shoeCol = o.shoes || pal.shoes || '#3b261d';
  const trim = o.trim || '#e6c575';

  ctx.fillStyle = shoeCol;
  ctx.fillRect(0, 0, W, H);

  // 鞋底深黑橡膠
  ctx.fillStyle = '#161418';
  ctx.fillRect(0, 0.88 * H, W, 0.12 * H);
  // 鞋扣／滾邊金飾
  ctx.fillStyle = trim;
  ctx.fillRect(0.38 * W, 0.42 * H, 0.24 * W, 0.035 * H);

  const luma = extractLumaMap(origTex, W, H, 0.65, 1.04, 0.80);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(luma, 0, 0);
  ctx.restore();

  return toCanvasTex(c, origTex);
}

// =========================================================================
// 7. 6 節獨立貓尾真實花紋貼圖（512x256，v=0 尾根 -> v=1 尾尖）
// =========================================================================
export function bakeCatTailTexture(pal) {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const pattern = pal.patternType || 'solid';
  const primary = pal.primaryColor || pal.tail || '#f39836';
  const secondary = pal.secondaryColor || '#b95111';
  const accent = pal.accentColor || pal.tailTip || '#fff2dc';
  const rng = mulberry32(707);

  // 底色漸層
  const g = ctx.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0.0, shiftHex(primary, -0.06, 0.02));
  g.addColorStop(0.76, primary);
  g.addColorStop(1.0, pattern === 'tuxedo' ? '#f6f8ff' : accent);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (pattern === 'tabby') {
    // 橘白虎斑：6 圈清晰環狀虎斑條紋＋奶油白尾尖
    const rings = [0.12, 0.26, 0.40, 0.54, 0.68, 0.80];
    for (const r of rings) {
      ctx.fillStyle = rgba(secondary, 0.86);
      ctx.fillRect(0, r * H - 10, W, 18);
      ctx.fillStyle = rgba(shiftHex(secondary, -0.10, 0), 0.55);
      ctx.fillRect(0, r * H - 4, W, 7);
    }
    const gTip = ctx.createLinearGradient(0, 0, 0, 0.20 * H);
    gTip.addColorStop(0, '#fffaf0');
    gTip.addColorStop(0.55, rgba(accent, 0.90));
    gTip.addColorStop(1, 'rgba(255,244,226,0)');
    ctx.fillStyle = gTip;
    ctx.fillRect(0, 0, W, 0.20 * H);
  } else if (pattern === 'tortoiseshell') {
    // 玳瑁貓尾：深棕黑底＋有機焦糖金橘斑駁＋暖金尾尖
    for (let i = 0; i < 34; i++) {
      const cx = rng() * W, cy = rng() * H;
      const rx = 24 + rng() * 58, ry = 14 + rng() * 34;
      const col = i % 3 === 0 ? accent : secondary;
      const gg = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
      gg.addColorStop(0, rgba(col, 0.90));
      gg.addColorStop(0.6, rgba(col, 0.55));
      gg.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'tuxedo') {
    // 賓士貓尾：烏黑到底＋清晰雪白尾尖（像沾了牛奶！）
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, W, 0.78 * H);
    const gTip = ctx.createLinearGradient(0, 0.72 * H, 0, 0.84 * H);
    gTip.addColorStop(0, primary);
    gTip.addColorStop(1, '#f7f9ff');
    ctx.fillStyle = gTip;
    ctx.fillRect(0, 0.72 * H, W, 0.12 * H);
    ctx.fillStyle = '#f7f9ff';
    ctx.fillRect(0, 0.84 * H, W, 0.16 * H);
  } else if (pattern === 'calico') {
    ctx.fillStyle = '#fbf5eb';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) {
      const cx = rng() * W, cy = rng() * H;
      ctx.fillStyle = rgba(i % 2 === 0 ? secondary : accent, 0.85);
      ctx.beginPath(); ctx.ellipse(cx, cy, 45, 28, 0, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pattern === 'point') {
    // 重點色貓尾：奶油底漸層到深可可尾尖
    const gPt = ctx.createLinearGradient(0, 0, 0, H);
    gPt.addColorStop(0.0, primary);
    gPt.addColorStop(0.45, mixHex(primary, secondary, 0.35));
    gPt.addColorStop(0.75, secondary);
    gPt.addColorStop(1.0, shiftHex(secondary, -0.08, 0));
    ctx.fillStyle = gPt;
    ctx.fillRect(0, 0, W, H);
  } else if (pattern === 'bicolor') {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, W, 0.72 * H);
    ctx.fillStyle = '#f6f8fc';
    ctx.fillRect(0, 0.72 * H, W, 0.28 * H);
  } else if (pattern === 'spotted') {
    ctx.fillStyle = pal.whiteRatio > 0.35 ? '#faf8f4' : primary;
    ctx.fillRect(0, 0, W, H);
    const spotCol = pal.whiteRatio > 0.35 ? primary : secondary;
    for (let i = 0; i < 18; i++) {
      const cx = rng() * W, cy = rng() * H;
      ctx.fillStyle = rgba(spotCol, 0.88);
      ctx.beginPath(); ctx.ellipse(cx, cy, 26 + rng() * 36, 16 + rng() * 24, 0, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pattern === 'blue_gray' || pattern === 'white' || pattern === 'black') {
    const gS = ctx.createLinearGradient(0, 0, 0, H);
    gS.addColorStop(0.0, shiftHex(primary, -0.05, 0));
    gS.addColorStop(0.82, primary);
    gS.addColorStop(1.0, mixHex(primary, accent, 0.35));
    ctx.fillStyle = gS;
    ctx.fillRect(0, 0, W, H);
  }

  // CR-0032：照片貓人的貓尾改以真實毛色縱向剖面投影（保留白胸→白尾尖、黑背→深色尾身等真的花色順序）
  const tailPhotoCoat = !!(pal?.catDna?.coatMap?.rgba);
  if (tailPhotoCoat) _paintPhotoCoatTail(ctx, W, H, pal);

  // CR-0025：將真實蒸餾斑塊與白爪／白尾尖映射至 6 節貓尾
  const tailPatches = pal.catDna?.patches;
  if (!tailPhotoCoat && Array.isArray(tailPatches) && tailPatches.length > 0) {
    for (let i = 0; i < Math.min(8, tailPatches.length); i++) {
      const p = tailPatches[i];
      const cx = p.x * W, cy = (0.1 + p.y * 0.78) * H;
      const rx = Math.max(18, p.r * W * 0.75);
      const ry = Math.max(12, p.r * H * 0.72);
      const gp = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
      gp.addColorStop(0, rgba(p.color, 0.76));
      gp.addColorStop(0.65, rgba(p.color, 0.42));
      gp.addColorStop(1, rgba(p.color, 0));
      ctx.fillStyle = gp;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (pal.hasWhitePaws && pattern !== 'point') {
    // WebGL flipY=true：y=0 為 v=1（尾尖），y=H 為 v=0（尾根）
    const gTip = ctx.createLinearGradient(0, 0, 0, 0.24 * H);
    gTip.addColorStop(0, '#fffaf2');
    gTip.addColorStop(0.55, 'rgba(255,250,242,0.88)');
    gTip.addColorStop(1, 'rgba(255,250,242,0)');
    ctx.fillStyle = gTip;
    ctx.fillRect(0, 0, W, 0.24 * H);
  }

  // 細微毛感縱向筆觸
  for (let i = 0; i < 90; i++) {
    const x = rng() * W;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.09)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x + (rng() - 0.5) * 10, H);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}


// =========================================================================
// 8. 男生高訂服飾 UV 烘焙（Base_Male 學院西裝領帶長褲 & HairSample_Male 英倫開襟）
// =========================================================================
export function bakeMaleBlazerTops(origTex, pal) {
  const W = 2048, H = 2048;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const o = pal.outfit || CAT_PRESETS.binbin.outfit;
  const main = o.main || '#242734';
  const shade = o.shade || '#12141c';
  const trim = o.trim || '#e6c575';
  const collar = o.collar || '#fbfcff';

  // 先畫原圖以保留 VRoid Base_Male 精確的白襯衫領口／袖口／翻領遮罩
  if (origTex?.image) {
    ctx.drawImage(origTex.image, 0, 0, W, H);
    const id = ctx.getImageData(0, 0, W, H);
    const d = id.data;
    const [mr, mg, mb] = hexToRgb(main);
    const [cr, cg, cb] = hexToRgb(collar);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 10) continue;
      const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      if (l > 0.72) {
        // 原本白襯衫領口與前襟保持俐落雪白
        const k = Math.min(1.04, 0.85 + l * 0.22);
        d[i] = Math.min(255, cr * k);
        d[i + 1] = Math.min(255, cg * k);
        d[i + 2] = Math.min(255, cb * k);
      } else {
        // 西裝外套區套用貓咪專屬高訂深色布料並保留立體褶皺
        const k = Math.min(1.25, 0.55 + l * 1.15);
        d[i] = Math.min(255, mr * k);
        d[i + 1] = Math.min(255, mg * k);
        d[i + 2] = Math.min(255, mb * k);
      }
    }
    ctx.putImageData(id, 0, 0);
  } else {
    ctx.fillStyle = main;
    ctx.fillRect(0, 0, W, H);
  }

  // CR-0027：套用高訂主題布料織紋（低透明乘算以保留白襯衫俐落感）
  ctx.save();
  ctx.globalAlpha = o.fabricStyle === 'street_block' ? 0.55 : 0.42;
  drawCoutureFabric(ctx, W, H, o, { x: 0, y: Math.round(H * 0.24), w: W, h: Math.round(H * 0.76) });
  ctx.restore();

  // 左胸紳士金邊徽章與袋巾點綴
  const ex = 0.615 * W, ey = 0.55 * H;
  ctx.save();
  ctx.fillStyle = o.ribbon || '#9e213c';
  ctx.strokeStyle = trim;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(ex - 30, ey - 32);
  ctx.lineTo(ex + 30, ey - 32);
  ctx.lineTo(ex + 26, ey + 12);
  ctx.lineTo(ex, ey + 38);
  ctx.lineTo(ex - 26, ey + 12);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = trim;
  ctx.beginPath(); ctx.arc(ex, ey + 2, 11, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  return toCanvasTex(c, origTex);
}

export function bakeMaleBlazerTie(origTex, pal) {
  const W = 256, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const o = pal.outfit || CAT_PRESETS.binbin.outfit;
  const rib = o.ribbon || '#9e213c';
  const trim = o.trim || '#e6c575';

  ctx.fillStyle = rib;
  ctx.fillRect(0, 0, W, H);
  // 學院斜紋絲綢領帶（雙色斜條紋）
  ctx.save();
  ctx.strokeStyle = rgba(trim, 0.85);
  ctx.lineWidth = 10;
  for (let i = -H; i < W + H; i += 34) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke();
  }
  // CR-0025：領帶細斜紋低調呼應貓咪真實副色／白胸色（維持高訂學院質感）
  const catAccent = pal.hasWhiteChest ? '#fff8ee' : (pal.secondaryColor || trim);
  ctx.strokeStyle = rgba(catAccent, 0.48);
  ctx.lineWidth = 5;
  for (let i = -H + 14; i < W + H; i += 34) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke();
  }
  ctx.restore();

  const luma = extractLumaMap(origTex, W, H, 0.70, 1.05, 0.82);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(luma, 0, 0); ctx.restore();
  return toCanvasTex(c, origTex);
}

export function bakeMaleTrousers(origTex, pal) {
  const W = 1024, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const o = pal.outfit || CAT_PRESETS.binbin.outfit;
  const base = shiftHex(o.shade || '#181c28', 0.06, -0.05);
  const stripe = o.plaidA || '#354560';

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  // 精緻英倫細直條紋西裝長褲
  ctx.fillStyle = rgba(stripe, 0.28);
  for (let x = 0; x < W; x += 22) ctx.fillRect(x, 0, 4, H);

  const luma = extractLumaMap(origTex, W, H, 0.62, 1.06, 0.82);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(luma, 0, 0); ctx.restore();
  return toCanvasTex(c, origTex);
}

export function bakeMaleCasualTops(origTex, pal) {
  const W = 2048, H = 2048;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const o = pal.outfit || CAT_PRESETS.orange.outfit;
  const main = o.main || '#2a3e63';
  const shade = o.shade || '#18243d';
  const trim = o.trim || '#ecc872';

  // 平滑連續高訂毛呢／針織連帽外套染色（無硬閾值色塊！保留原 3D 布料褶皺與光影）
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.0, shiftHex(main, 0.08, 0.02));
  g.addColorStop(0.65, main);
  g.addColorStop(1.0, shade);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // CR-0027：套用高訂主題布料織紋（焦糖格紋／潮酷拼色／人字呢／水手條紋）
  drawCoutureFabric(ctx, W, H, o);
  ctx.fillStyle = rgba(trim, 0.85);
  ctx.fillRect(0, 0.905 * H, W, 0.010 * H);
  ctx.fillRect(0, 0.922 * H, W, 0.006 * H);

  const luma = extractLumaMap(origTex, W, H, 0.62, 1.06, 0.80);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(luma, 0, 0);
  ctx.restore();

  return toCanvasTex(c, origTex);
}

export function bakeCatEarOuterTexture(pal, side = 'left') {
  // CR-0025：左／右獨立不對稱貓耳外耳貼圖（吃真實 leftEarColor / rightEarColor＋單側斑塊＋蓬鬆耳緣絨毛）
  const W = 256, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const dna = pal.catDna || {};
  const photoCoat = _getCoatCanvas(pal);
  // CR-0032：照片模式直接由頭部左右象限取樣真實耳毛色（保留左右耳不對稱），其餘才用分區平均色
  const sampledEar = photoCoat ? _coatRegionAvg(pal, side === 'right' ? 0.54 : 0.04, 0.02, side === 'right' ? 0.96 : 0.46, 0.38) : null;
  const earBase = sampledEar
    || (side === 'right'
      ? (dna.rightEarColor || pal.primaryColor || '#e99442')
      : (dna.leftEarColor || pal.primaryColor || '#e99442'));
  const sec = pal.secondaryColor || shiftHex(earBase, -0.22, 0.05);
  const acc = pal.accentColor || '#fff5e6';
  const fluff = dna.fluffiness ?? 0.5;

  // 耳根到耳尖自然漸層（耳尖略深立體）
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.0, earBase);
  g.addColorStop(0.68, shiftHex(earBase, -0.05, 0.04));
  g.addColorStop(1.0, pal.patternType === 'point' ? sec : shiftHex(earBase, -0.18, 0.06));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 照片模式：把同側頭部象限毛色拓撲鋪進耳朵，耳緣保留自然深色漸層
  if (photoCoat) {
    const sx0 = (side === 'right' ? 0.52 : 0.02) * photoCoat.w;
    const sw = 0.46 * photoCoat.w;
    const sh = 0.46 * photoCoat.h;
    ctx.save();
    ctx.globalAlpha = 0.74;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(photoCoat.canvas, sx0, 0.01 * photoCoat.h, sw, sh, 0, 0, W, H);
    ctx.restore();
    const gEdge = ctx.createLinearGradient(0, 0, 0, H);
    gEdge.addColorStop(0.0, 'rgba(32, 20, 24, 0.22)');
    gEdge.addColorStop(0.35, 'rgba(32, 20, 24, 0)');
    gEdge.addColorStop(1.0, rgba(shiftHex(earBase, -0.22, 0.08), 0.38));
    ctx.fillStyle = gEdge;
    ctx.fillRect(0, 0, W, H);
  }

  // 疊加同側真實蒸餾斑塊（左耳吃 x<0.52 的斑塊，右耳吃 x>0.48 的斑塊）
  if (!photoCoat && Array.isArray(dna.patches)) {
    const sidePatches = dna.patches.filter((p) => (side === 'left' ? p.x <= 0.52 : p.x >= 0.48) && p.y <= 0.55);
    for (const p of sidePatches.slice(0, 3)) {
      const cx = (side === 'left' ? p.x * 1.8 : (p.x - 0.45) * 1.8) * W;
      const cy = Math.min(0.85, p.y * 1.5) * H;
      const rad = Math.max(24, p.r * W * 1.4);
      const gp = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
      gp.addColorStop(0, rgba(p.color, 0.85));
      gp.addColorStop(0.65, rgba(p.color, 0.45));
      gp.addColorStop(1, rgba(p.color, 0));
      ctx.fillStyle = gp;
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 若為長毛／絨毛貓，在耳根與耳緣加上柔和亮色耳簇毛（ear tufts）
  if (fluff >= 0.48) {
    ctx.strokeStyle = rgba(acc, 0.45 + (fluff - 0.48) * 0.5);
    ctx.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      const x = (i / 24) * W;
      ctx.beginPath();
      ctx.moveTo(x, H * 0.02);
      ctx.lineTo(x + (i % 2 === 0 ? 4 : -4), H * (0.18 + fluff * 0.14));
      ctx.stroke();
    }
  }

  // CR-0026：老年貓耳尖與耳緣自然花白銀霜挑染
  if (dna.ageStage === 'senior') {
    const gEs = ctx.createLinearGradient(0, 0, 0, H);
    gEs.addColorStop(0.0, 'rgba(236, 240, 248, 0.42)');
    gEs.addColorStop(0.55, 'rgba(236, 240, 248, 0.16)');
    gEs.addColorStop(1.0, 'rgba(246, 248, 255, 0.62)');
    ctx.fillStyle = gEs;
    ctx.fillRect(0, 0, W, H);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// =========================================================================
// CR-0028：3A 高訂布料程式生成微凹凸法線貼圖（Tangent-Space Normal Map，6 大布料專屬織紋）
// =========================================================================
const _fabricNormalCache = new Map();

export function bakeFabricNormalMap(fabricStyle = 'academy') {
  const key = fabricStyle || 'academy';
  if (_fabricNormalCache.has(key)) return _fabricNormalCache.get(key);

  const S = 256;
  const hMap = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let h = 0.5;
      if (key === 'tartan_knit') {
        // 粗針織斜紋與菱格編織肌理
        h = 0.5 + 0.24 * Math.sin((x + y) * 0.78) + 0.16 * Math.cos((x - y) * 0.39) + 0.10 * Math.sin(y * 1.57);
      } else if (key === 'satin_lace') {
        // 細緻絲緞斜織與微菱格珠光
        h = 0.5 + 0.12 * Math.sin((x + y) * 1.15) * Math.cos((x - y) * 1.15) + 0.06 * Math.sin(x * 2.2);
      } else if (key === 'street_block') {
        // 機能防撕裂細格紋（Ripstop Micro-Grid）
        const gx = (x % 8 === 0) ? 0.26 : 0;
        const gy = (y % 8 === 0) ? 0.26 : 0;
        h = 0.45 + gx + gy + 0.06 * Math.sin(x * 1.4) * Math.sin(y * 1.4);
      } else if (key === 'tweed') {
        // 復古英倫人字呢（Herringbone Wool）立體凹凸
        const col = Math.floor(x / 16) % 2;
        const diag = col === 0 ? (x + y) : (x - y);
        h = 0.5 + 0.30 * Math.sin(diag * 0.92) + 0.12 * Math.cos(y * 1.84);
      } else if (key === 'sailor') {
        // 清新細密棉府綢十字平紋
        h = 0.5 + 0.14 * Math.sin(x * 1.8) + 0.14 * Math.sin(y * 1.8);
      } else {
        // 貴族學院精紡毛呢斜紋（Wool Gabardine）
        h = 0.5 + 0.22 * Math.sin((x * 1.3 + y * 0.9) * 0.95) + 0.08 * Math.cos(y * 2.1);
      }
      hMap[y * S + x] = h;
    }
  }

  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const strength = 2.2;

  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S;
    const yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;
      const dx = (hMap[y * S + xp] - hMap[y * S + xm]) * strength;
      const dy = (hMap[yp * S + x] - hMap[ym * S + x]) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);
      const o = (y * S + x) * 4;
      d[o] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      d[o + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      d[o + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  _fabricNormalCache.set(key, tex);
  return tex;
}
