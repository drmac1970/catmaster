// CR-0044（v1.21.0）：貓人分享卡（純 Canvas 2D 合成；不連網、不上傳、不追蹤）。
// 卡片固定 1080×1350（4:5），底部固定帶 CatMaster 來源連結與「V2 My Cat Forge 開發中」，
// 朋友看到貼文時自然知道去哪裡下載 V1——V2 擴散飛輪的第一個零成本鉤子。
export const SHARE_CARD_W = 1080;
export const SHARE_CARD_H = 1350;
export const SHARE_CARD_FOOTER = 'github.com/drmac1970/catmaster';
export const SHARE_CARD_V2 = 'V2 My Cat Forge 開發中';
const FONT = '"PingFang TC", "PingFang SC", "Noto Sans TC", "Microsoft JhengHei", "Heiti TC", sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  const s = String(text ?? '');
  if (ctx.measureText(s).width <= maxWidth) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(s.slice(0, mid) + '…').width <= maxWidth) lo = mid; else hi = mid - 1;
  }
  return s.slice(0, Math.max(1, lo)).trimEnd() + '…';
}

function font(ctx, weight, size, family = FONT) { ctx.font = weight + ' ' + size + 'px ' + family; }

function drawPaw(ctx, x, y, size, color) {
  // 簡化貓掌：四個腳趾＋中央肉墊（與 App 內建貓掌 mark 同一語言）
  ctx.save();
  ctx.fillStyle = color;
  const u = size / 24;
  for (const [cx, cy, rx, ry] of [[6.6, 9.6, 1.9, 2.2], [10, 6.4, 1.9, 2.2], [14, 6.4, 1.9, 2.2], [17.4, 9.6, 1.9, 2.2]]) {
    ctx.beginPath(); ctx.ellipse(x + cx * u, y + cy * u, rx * u, ry * u, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(x + 12 * u, y + 10.4 * u);
  ctx.bezierCurveTo(x + 15.2 * u, y + 10.4 * u, x + 17.2 * u, y + 12.6 * u, x + 17.2 * u, y + 15 * u);
  ctx.bezierCurveTo(x + 17.2 * u, y + 17.4 * u, x + 15 * u, y + 18.6 * u, x + 13.2 * u, y + 18.6 * u);
  ctx.bezierCurveTo(x + 12.6 * u, y + 18.6 * u, x + 12.3 * u, y + 18 * u, x + 12 * u, y + 18 * u);
  ctx.bezierCurveTo(x + 11.7 * u, y + 18 * u, x + 11.4 * u, y + 18.6 * u, x + 10.8 * u, y + 18.6 * u);
  ctx.bezierCurveTo(x + 9 * u, y + 18.6 * u, x + 6.8 * u, y + 17.4 * u, x + 6.8 * u, y + 15 * u);
  ctx.bezierCurveTo(x + 6.8 * u, y + 12.6 * u, x + 8.8 * u, y + 10.4 * u, x + 12 * u, y + 10.4 * u);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawFallbackCat(ctx, cx, baseY, pal) {
  // 沒有即時 3D 擷取時（例如簡報模式）：用色票畫一隻平面貓，不冒充真機渲染。
  const primary = pal.primaryColor || pal.hair || '#f7a54a';
  const second = pal.secondaryColor || pal.hairShade || '#e08a3c';
  const accent = pal.accentColor || '#f6d8a8';
  const eye = pal.eyeColor || '#3b8f6b';
  const outfit = pal.outfit?.main || pal.colors?.outfit || '#3c537a';
  ctx.save();
  ctx.translate(cx, baseY);
  // 身體
  ctx.fillStyle = outfit;
  roundRect(ctx, -118, -250, 236, 250, 110); ctx.fill();
  // 耳朵
  ctx.fillStyle = primary;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 138, -470);
    ctx.lineTo(s * 118, -610);
    ctx.lineTo(s * 22, -520);
    ctx.closePath(); ctx.fill();
  }
  // 內耳
  ctx.fillStyle = second;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 120, -486);
    ctx.lineTo(s * 110, -566);
    ctx.lineTo(s * 50, -514);
    ctx.closePath(); ctx.fill();
  }
  // 頭
  ctx.fillStyle = primary;
  ctx.beginPath(); ctx.ellipse(0, -420, 160, 140, 0, 0, Math.PI * 2); ctx.fill();
  // 口鼻白斑
  ctx.fillStyle = accent;
  ctx.beginPath(); ctx.ellipse(0, -368, 74, 58, 0, 0, Math.PI * 2); ctx.fill();
  // 眼睛
  ctx.fillStyle = eye;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 62, -440, 26, 32, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#1b1410';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 62, -440, 11, 24, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 62 + 9, -452, 6, 0, Math.PI * 2); ctx.fill(); }
  // 鼻
  ctx.fillStyle = '#e58a94';
  ctx.beginPath(); ctx.moveTo(-11, -392); ctx.lineTo(11, -392); ctx.lineTo(0, -377); ctx.closePath(); ctx.fill();
  // 嘴
  ctx.strokeStyle = '#5b3a26'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -377); ctx.quadraticCurveTo(-14, -358, -28, -370); ctx.moveTo(0, -377); ctx.quadraticCurveTo(14, -358, 28, -370); ctx.stroke();
  // 鬍鬚
  ctx.strokeStyle = 'rgba(42,25,11,.45)'; ctx.lineWidth = 3;
  for (const s of [-1, 1]) for (const dy of [-4, 12]) {
    ctx.beginPath(); ctx.moveTo(s * 92, -384 + dy); ctx.lineTo(s * 176, -392 + dy * 1.8); ctx.stroke();
  }
  ctx.restore();
}

/**
 * 合成貓人分享卡。
 * @param {{ catName?: string, metaLine?: string, palette?: object, avatar?: HTMLImageElement|null }} opts
 * @returns {{ dataUrl: string, width: number, height: number, usedAvatar: boolean }}
 */
export function composeShareCard({ catName = '我的貓人', metaLine = '', palette = {}, avatar = null } = {}) {
  const W = SHARE_CARD_W, H = SHARE_CARD_H;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // 1) 暖紙底色＋極淡斜紋
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#fbf4e8'); bg.addColorStop(1, '#eeddc4');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.strokeStyle = 'rgba(42, 25, 11, .04)'; ctx.lineWidth = 2;
  for (let i = -H; i < W; i += 72) { ctx.beginPath(); ctx.moveTo(i, H); ctx.lineTo(i + H, 0); ctx.stroke(); }
  ctx.restore();

  // 2) 品牌列：貓掌 mark ＋ CatMaster
  const mark = ctx.createLinearGradient(72, 64, 128, 120);
  mark.addColorStop(0, '#f8b571'); mark.addColorStop(1, '#c9782f');
  roundRect(ctx, 72, 64, 56, 56, 18); ctx.fillStyle = mark; ctx.fill();
  drawPaw(ctx, 72, 60, 56, '#2a190b');
  ctx.fillStyle = '#2a190b'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  font(ctx, 700, 38); ctx.fillText('CatMaster', 146, 93);
  ctx.fillStyle = '#7a5a3f'; ctx.textAlign = 'right'; font(ctx, 500, 22);
  ctx.fillText('3D 貓人桌上夥伴', 1008, 93);

  // 3) 主視覺框：暖桃色漸層＋聚光
  ctx.save();
  roundRect(ctx, 64, 150, 952, 850, 44); ctx.clip();
  const panel = ctx.createLinearGradient(0, 150, 0, 1000);
  panel.addColorStop(0, '#ffecd2'); panel.addColorStop(1, '#f6bd7d');
  ctx.fillStyle = panel; ctx.fillRect(64, 150, 952, 850);
  const spot = ctx.createRadialGradient(540, 560, 40, 540, 560, 380);
  spot.addColorStop(0, 'rgba(255,255,255,.7)'); spot.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = spot; ctx.beginPath(); ctx.arc(540, 560, 380, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(42, 25, 11, .07)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(540, 600, 330, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([4, 16]); ctx.strokeStyle = 'rgba(42, 25, 11, .10)';
  ctx.beginPath(); ctx.arc(540, 600, 372, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  // 4) 貓人（即時 3D 畫面擷取；失敗才用平面色票備援）
  let usedAvatar = false;
  const aw = avatar ? (avatar.naturalWidth || avatar.width || 0) : 0;
  const ah = avatar ? (avatar.naturalHeight || avatar.height || 0) : 0;
  if (avatar && aw > 0 && ah > 0) {
    const maxW = 800, maxH = 800;
    const s = Math.min(maxW / aw, maxH / ah);
    const dw = aw * s, dh = ah * s;
    const dx = 540 - dw / 2, dy = 968 - dh;
    ctx.save();
    ctx.shadowColor = 'rgba(42, 25, 11, .22)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 20;
    ctx.drawImage(avatar, dx, dy, dw, dh);
    ctx.restore();
    usedAvatar = true;
  } else {
    drawFallbackCat(ctx, 540, 962, palette);
  }
  // 底部柔和地面陰影
  ctx.save(); ctx.translate(540, 956); ctx.scale(1, .22);
  const floor = ctx.createRadialGradient(0, 0, 20, 0, 0, 300);
  floor.addColorStop(0, 'rgba(42, 25, 11, .18)'); floor.addColorStop(1, 'rgba(42, 25, 11, 0)');
  ctx.fillStyle = floor; ctx.beginPath(); ctx.arc(0, 0, 300, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.restore();

  // 5) 名字與特徵行
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2a190b'; font(ctx, 700, 62);
  ctx.fillText(fitText(ctx, catName || '我的貓人', 900), 540, 1092);
  if (metaLine) {
    ctx.fillStyle = '#6b4a30'; font(ctx, 500, 30);
    ctx.fillText(fitText(ctx, metaLine, 900), 540, 1148);
  }

  // 6) 分隔線與頁尾（來源連結 ＋ V2 提示）
  ctx.strokeStyle = 'rgba(42, 25, 11, .16)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(72, 1198); ctx.lineTo(1008, 1198); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2a190b'; font(ctx, 650, 27);
  ctx.fillText('用 CatMaster 把自家貓變成 3D 貓人', 72, 1250);
  ctx.fillStyle = '#7a5a3f'; font(ctx, 500, 23);
  ctx.fillText(SHARE_CARD_FOOTER, 72, 1294);

  font(ctx, 650, 21);
  const tw = ctx.measureText(SHARE_CARD_V2).width;
  const pw = Math.ceil(tw) + 40, ph = 46, px = 1008 - pw, py = 1266;
  const pill = ctx.createLinearGradient(px, py, px + pw, py + ph);
  pill.addColorStop(0, '#f6b06a'); pill.addColorStop(1, '#e08a3c');
  roundRect(ctx, px, py, pw, ph, 23); ctx.fillStyle = pill; ctx.fill();
  ctx.fillStyle = '#2a190b'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(SHARE_CARD_V2, px + pw / 2, py + ph / 2 + 1);

  return { dataUrl: c.toDataURL('image/png'), width: W, height: H, usedAvatar };
}
