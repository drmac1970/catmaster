// CatMaster CR-0019（v0.9.0）：macOS 系統列 Tray（程式產生的貓耳剪影模板圖示，無外部素材）＋視窗位置／尺寸記憶
const zlib = require('zlib');
const { Tray, Menu, nativeImage, screen, app } = require('electron');
const profile = require('./profile.cjs');

// ---- 純 Node 產生 PNG（RGBA）：貓頭＋兩隻尖耳剪影，4× 超取樣抗鋸齒 ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function inTri(px, py, a, b, c) { const s = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]); const p = [px, py]; const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); }
function catEarShape(x, y) {
  // 32×32 座標系：頭（橢圓）＋左右耳（三角形）；眼睛挖空成兩個小橢圓，讓剪影一看就是貓
  const head = ((x - 16) / 11.5) ** 2 + ((y - 19.5) / 9.5) ** 2 <= 1;
  const earL = inTri(x, y, [4.5, 3], [4, 16], [14, 11.5]);
  const earR = inTri(x, y, [27.5, 3], [28, 16], [18, 11.5]);
  const eye = ((x - 11.8) / 1.6) ** 2 + ((y - 19) / 2.3) ** 2 <= 1 || ((x - 20.2) / 1.6) ** 2 + ((y - 19) / 2.3) ** 2 <= 1;
  return (head || earL || earR) && !eye;
}
function catIconPng(size) {
  const ss = 4, rgba = Buffer.alloc(size * size * 4); const k = 32 / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let hit = 0; for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) if (catEarShape((x + (i + 0.5) / ss) * k, (y + (j + 0.5) / ss) * k)) hit++;
    const o = (y * size + x) * 4; rgba[o] = rgba[o + 1] = rgba[o + 2] = 0; rgba[o + 3] = Math.round(255 * hit / (ss * ss));
  }
  return encodePng(size, size, rgba);
}
function makeTrayIcon() {
  const img = nativeImage.createFromBuffer(catIconPng(16), { scaleFactor: 1 });
  img.addRepresentation({ scaleFactor: 2, buffer: catIconPng(32) });
  if (process.platform === 'darwin') img.setTemplateImage(true);
  return img;
}

// ---- 視窗位置記憶 ----
function visibleEnough(b) {
  return screen.getAllDisplays().some((d) => { const a = d.workArea; const ix = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x); const iy = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y); return ix >= Math.min(160, b.width * 0.4) && iy >= Math.min(200, b.height * 0.4); });
}
function restoreBounds(def) {
  // CR-0040：修正鍵名不一致（以前存 patch.window、讀 prefs.window，profile 兩邊都不認得，拖曳位置其實從沒被記住）
  const w = profile.getPrefs().windowBounds;
  if (w && w.width >= 260 && w.height >= 320 && w.width <= 4000 && w.height <= 4000 && visibleEnough(w)) return { bounds: w, restored: true };
  return { bounds: def, restored: false, reason: w ? 'offscreen' : 'none' };
}
function attachWindowState(win, { debounceMs = 600, onSaved } = {}) {
  let t = 0; const saveNow = () => { if (win.isDestroyed()) return; const b = win.getBounds(); profile.setPrefs({ windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height } }); onSaved && onSaved(b); };
  const deb = () => { clearTimeout(t); t = setTimeout(saveNow, debounceMs); };
  win.on('move', deb); win.on('resize', deb); win.on('close', () => { clearTimeout(t); saveNow(); });
  return { saveNow };
}

// ---- 系統列 Tray ----
function setupTray(win, { getLlmStatus, startLlm, stopLlm, quit } = {}) {
  const tray = new Tray(makeTrayIcon());
  tray.setToolTip('CatMaster 桌面貓人');
  const st = { clickThrough: profile.getPrefs().clickThrough !== false };
  const send = (cmd) => { if (!win.isDestroyed()) win.webContents.send('ui:command', cmd); };
  const show = () => { if (win.isDestroyed()) return; if (!win.isVisible()) win.showInactive(); win.moveTop?.(); };
  function build() {
    const visible = !win.isDestroyed() && win.isVisible();
    const top = !win.isDestroyed() && win.isAlwaysOnTop();
    const ls = getLlmStatus ? getLlmStatus() : null; const llmOn = ls && (ls.state === 'ready' || ls.state === 'starting');
    const tpl = [
      { label: visible ? '隱藏貓咪' : '顯示貓咪', click: () => { if (win.isVisible()) win.hide(); else show(); build(); } },
      { type: 'separator' },
      { label: '永遠置頂', type: 'checkbox', checked: top, click: (mi) => { win.setAlwaysOnTop(mi.checked, 'floating'); profile.setPrefs({ alwaysOnTop: mi.checked }); build(); } },
      { label: '透明處點擊穿透', type: 'checkbox', checked: st.clickThrough, click: (mi) => { st.clickThrough = mi.checked; profile.setPrefs({ clickThrough: mi.checked }); send({ cmd: 'clickThrough', value: mi.checked }); build(); } },
      { type: 'separator' },
      { label: '開啟主選單…', click: () => { show(); send({ cmd: 'open', tab: 'home' }); } },
      { label: '上傳貓照變身…', click: () => { show(); send({ cmd: 'open', tab: 'gen' }); } },
      { label: '跟貓咪說話', click: () => { show(); send({ cmd: 'chat' }); } },
      { label: '🎤 語音輸入（⌘⇧Space／Ctrl⇧Space）', click: () => { show(); send({ cmd: 'voiceToggle', source: 'tray' }); } },
      { label: llmOn ? '停止本機免費 AI' : '啟動本機免費 AI', enabled: !!(startLlm && stopLlm), click: () => { (llmOn ? stopLlm() : startLlm()); } },
      { type: 'separator' },
      { label: '結束 CatMaster', click: () => (quit ? quit() : app.quit()) },
    ];
    const menu = Menu.buildFromTemplate(tpl); tray.setContextMenu(menu); api.menu = menu; api.labels = tpl.filter((x) => x.label).map((x) => x.label + (x.type === 'checkbox' ? (x.checked ? '[✓]' : '[ ]') : ''));
    return menu;
  }
  const api = { tray, build, st, menu: null, labels: [], setClickThrough: (v) => { st.clickThrough = !!v; build(); } };
  win.on('show', build); win.on('hide', build);
  build();
  return api;
}
module.exports = { setupTray, attachWindowState, restoreBounds, makeTrayIcon, catIconPng };
