// CatMaster MVP 桌面殼：透明、無邊框、置頂，站在工作區（Dock / 工作列上緣）底部
// CR-0018（v0.8.0）：精簡收合式操作列、點擊穿透（透明處滑鼠穿到桌面）、角色檔案（記住最後的 VRM）、AI 對話（OpenAI-compatible）
// CR-0019（v0.9.0）：多貓收藏櫃（library:*）、內建本機免費 AI 引擎一鍵啟停（localLlm:*）、語音清單／語速、系統列 Tray、視窗位置記憶、使用者偏好（prefs:*）
const { app, BrowserWindow, screen, ipcMain, globalShortcut, session, systemPreferences, shell, dialog } = require('electron');
const path = require('path');
if (process.env.CATMASTER_USERDATA) app.setPath('userData', process.env.CATMASTER_USERDATA); // 測試用：獨立 userData，不動正式設定
// CR-0040（v1.17.0）：單一實例鎖。以前重複啟動（雙擊 start-catmaster.command、npm run desktop）會疊出多隻貓在同一個位置，
// 按一次結束只關掉最上面那隻、下面那隻立刻露出來，看起來像「結束後又馬上打開」，要按好幾次才全關。
// 第二個實例直接退出，並通知第一個實例把貓人叫回最上層。
const gotSingleInstanceLock = typeof app.requestSingleInstanceLock === 'function' ? app.requestSingleInstanceLock() : true;
if (!gotSingleInstanceLock) {
  app.quit();
  return; // CommonJS 模組最上層 return：不再建立視窗、Tray 或任何 IPC
}
const profile = require('./profile.cjs');
const localLlm = require('./local_llm.cjs');
const shellUi = require('./shell_ui.cjs');
// CR-0031（v1.8.0）：本機語音輸入（whisper.cpp）＋全域熱鍵呼叫貓人說話
const stt = require('./stt.cjs');
const VOICE_HOTKEY = process.env.CATMASTER_VOICE_HOTKEY || 'CommandOrControl+Shift+Space';
let voiceHotkeyOk = false;
function registerVoiceHotkey() {
  try {
    voiceHotkeyOk = globalShortcut.register(VOICE_HOTKEY, () => {
      if (!win || win.isDestroyed()) return;
      if (!win.isVisible()) win.showInactive();
      if (win.isMinimized()) win.restore();
      win.webContents.send('ui:command', { cmd: 'voiceToggle', source: 'hotkey' });
    });
  } catch (e) { voiceHotkeyOk = false; }
  if (!voiceHotkeyOk) console.warn('[voice] 全域熱鍵註冊失敗，可能已被其他程式佔用：', VOICE_HOTKEY);
}
let win = null, trayApi = null, winState = null;
let quitting = false;
function quitApp() {
  if (quitting) return;
  quitting = true;
  try { trayApi?.tray?.destroy?.(); } catch {}
  app.quit();
}
const APP_DIR = path.join(__dirname, '..');

function loadAppPage(w) {
  const devUrl = process.env.VITE_DEV_URL;
  if (devUrl) w.loadURL(devUrl + '?mode=desktop');
  else w.loadFile(path.join(APP_DIR, 'dist', 'index.html'), { query: { mode: 'desktop' } });
  // CR-0038：BlueMagpie-TTS 是預設語音；App 頁面載入後在背景預熱模型（第一句不用等 20 秒），閒置 15 分鐘自動釋放約 10 GB 記憶體
  w.webContents.once('did-finish-load', () => setTimeout(() => {
    try { if (profile.getPrefs().voice?.muted !== true) require('./tts.cjs').prewarmBluemagpie(); } catch {}
  }, 2600));
}

// CR-0037（v1.14.0）：第一次啟動或更新後原始碼有變時，先在 Electron 視窗內顯示「正在建立模型…」進度，
// 再於主程序跑 vite build，完成後才載入 App。以前啟動器在背景默默重建，畫面全空，常被誤認程式壞了。
function startBootBuild(w) {
  const send = (payload) => { try { if (w && !w.isDestroyed()) w.webContents.executeJavaScript('window.__splash && window.__splash(' + JSON.stringify(payload) + ')').catch(() => {}); } catch {} };
  w.webContents.once('did-finish-load', async () => {
    const t0 = Date.now();
    send({ pct: 8, text: '正在準備本機模型環境…' });
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      const pct = Math.min(88, 8 + step * 6);
      const text = pct < 32 ? '正在轉譯模型與介面程式碼…' : pct < 62 ? '正在打包 3D 模型與材質…' : '正在完成最佳化…';
      send({ pct, text });
    }, 320);
    try {
      const { build } = await import('vite');
      await build({ root: APP_DIR, logLevel: 'warn' });
      clearInterval(timer);
      send({ pct: 100, text: '模型建立完成，正在載入貓人…' });
      console.log('[boot] 首次建立模型完成，耗時 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒');
      setTimeout(() => { if (w && !w.isDestroyed()) loadAppPage(w); }, 500);
    } catch (e) {
      clearInterval(timer);
      console.error('[boot] 建立模型失敗：', e);
      send({ error: '建立模型時發生錯誤：' + (e?.message || e) + '（詳細訊息在終端機）' });
    }
  });
}

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const w = 560, h = 820;
  const def = { x: workArea.x + workArea.width - w - 24, y: workArea.y + workArea.height - h, width: w, height: h };
  const rb = shellUi.restoreBounds(def); const prefs = profile.getPrefs();
  win = new BrowserWindow({
    ...rb.bounds,
    transparent: true, frame: false, hasShadow: false, resizable: true,
    acceptFirstMouse: true, // CR-0040：貓人視窗通常不是前景 App，第一個點擊就要生效（不必先點一下激活視窗）
    alwaysOnTop: prefs.alwaysOnTop !== false, backgroundColor: '#00000000', title: 'CatMaster',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  if (prefs.alwaysOnTop !== false) win.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  winState = shellUi.attachWindowState(win);
  try { trayApi = shellUi.setupTray(win, { getLlmStatus: localLlm.status, startLlm: localLlm.start, stopLlm: localLlm.stop, quit: quitApp }); } catch (e) { console.warn('[tray] 無法建立系統列圖示：', e.message); }
  const needBootBuild = process.env.CATMASTER_BOOT_BUILD === '1' && !process.env.VITE_DEV_URL;
  if (needBootBuild) {
    startBootBuild(win); // 先註冊 did-finish-load 再載入 splash，避免競態
    win.loadFile(path.join(__dirname, 'splash.html'));
  } else {
    loadAppPage(win);
  }

  // 自我測試：CATMASTER_SELFTEST=輸出PNG路徑 時，等畫面穩定後擷取視窗內容並結束（不需要螢幕錄製權限）
  const selftest = process.env.CATMASTER_SELFTEST;
  win.webContents.on('console-message', (event) => { if (selftest) console.log('[renderer]', event.level, event.message); });
  if (selftest) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const img = await win.webContents.capturePage();
      require('fs').writeFileSync(selftest, img.toPNG());
      console.log('[selftest] bounds', JSON.stringify(win.getBounds()), 'restored', rb.restored, 'workArea', JSON.stringify(screen.getPrimaryDisplay().workArea), 'alwaysOnTop', win.isAlwaysOnTop(), 'tray', trayApi ? JSON.stringify(trayApi.labels) : 'none');
      app.quit();
    }, Number(process.env.CATMASTER_SELFTEST_MS || 4000)));
  }
}

// CR-0039（v1.16.0）：按住 3D 貓人拖曳 → 搬動整個無邊框視窗；以螢幕游標位移計算新位置（多螢幕／縮放皆正確）
const winDrag = require('./window_drag.cjs').attachDragIpc(ipcMain, { BrowserWindow, screen, onEnd: () => { try { winState?.saveNow?.(); } catch {} } });
// CR-0018：點擊穿透——渲染程序判斷滑鼠在「透明處」（不在角色或操作列上）時要求穿透，forward 讓滑鼠移動事件照常送回來
ipcMain.on('win:ignoreMouse', (e, ignore) => {
  if (ignore && winDrag.active()) return; // CR-0039：拖曳貓人途中一律不切換成穿透，避免拖到一半掉事件
  const w = BrowserWindow.fromWebContents(e.sender); if (!w || w.isDestroyed()) return;
  try { w.setIgnoreMouseEvents(!!ignore, { forward: true }); } catch {}
});
// CR-0019：渲染程序回報 UI 狀態（點擊穿透開關）→ 同步 Tray 勾選
ipcMain.on('ui:state', (_e, s = {}) => { if (trayApi && typeof s.clickThrough === 'boolean') trayApi.setClickThrough(s.clickThrough); });
// CR-0012：本機系統 TTS（真實語音對嘴用；CR-0019 加語音清單與語速）
const tts = require('./tts.cjs');
tts.registerTts(ipcMain);
// CR-0038：BlueMagpie-TTS 是預設語音；App 啟動後在背景預熱模型（第一句不用等 20 秒），閒置 15 分鐘自動釋放 10 GB 記憶體

// CR-0015：一鍵生成 3D 貓人（本機管線 IPC：pipeline:check / pickImage / run / cancel / readResult，事件 pipeline:progress）
require('./pipeline.cjs').registerPipeline(ipcMain);
// CR-0018：角色檔案（profile:*）與 AI 對話（llm:*）；CR-0019：收藏櫃（library:*）、偏好（prefs:*）、llm:cancel
profile.registerProfile(ipcMain);
require('./llm.cjs').registerLlm(ipcMain);
// CR-0048（v1.21.5）：自動更新（electron-updater，GitHub Releases 通道；prefs.autoUpdate 預設開啟）
const updater = require('./updater.cjs');
const updaterApi = updater.registerUpdater(ipcMain, { getWindow: () => win, profile });
// CR-0019：本機免費 AI 引擎（預設不啟動；App 結束時自動收掉子行程）
localLlm.registerLocalLlm(ipcMain, { onChange: () => { try { trayApi && trayApi.build(); } catch {} } });
// CR-0031：只放行麥克風權限給本 App 自己的視窗；語音轉寫 100% 在本機進行
function setupVoicePermissions() {
  try {
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => { cb(permission === 'media' || permission === 'audioCapture'); });
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media' || permission === 'audioCapture');
  } catch (e) { console.warn('[voice] 權限處理器設定失敗：', e.message); }
}
ipcMain.handle('voice:status', () => { const d = stt.detectStt(); return { ok: d.ok, available: d.ok, hotkey: VOICE_HOTKEY, hotkeyRegistered: voiceHotkeyOk, engine: 'whisper.cpp', modelName: d.modelName, modelsDir: d.modelsDir, error: d.error || null }; });
ipcMain.handle('voice:ensureMic', async () => {
  if (process.platform !== 'darwin') return { ok: true };
  try {
    const cur = systemPreferences.getMediaAccessStatus('microphone');
    if (cur === 'granted') return { ok: true, status: cur };
    if (cur === 'denied' || cur === 'restricted') return { ok: false, status: cur, error: '麥克風權限被拒絕了。請到「系統設定 → 隱私權與安全性 → 麥克風」打開 CatMaster，再試一次。' };
    const granted = await systemPreferences.askForMediaAccess('microphone');
    return { ok: !!granted, status: granted ? 'granted' : 'denied', error: granted ? null : '沒有取得麥克風權限，請到「系統設定 → 隱私權與安全性 → 麥克風」打開 CatMaster。' };
  } catch (e) { return { ok: true, status: 'unknown' }; }
});
// CR-0044（v1.21.0）：V2 藍圖外部連結——只允許開啟 CatMaster 專案網址（不讓 renderer 任意開頁面）
ipcMain.handle('catmaster:openExternal', async (_e, { url } = {}) => {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol !== 'https:' || u.origin !== 'https://github.com' || !(u.pathname === '/drmac1970/catmaster' || u.pathname.startsWith('/drmac1970/catmaster/'))) {
      return { ok: false, error: '只允許開啟 CatMaster 專案連結' };
    }
    await shell.openExternal(u.toString());
    return { ok: true, url: u.toString() };
  } catch (e) { return { ok: false, error: e.message || String(e) }; }
});
// CR-0044（v1.21.0）：貓人分享卡存檔（PNG；由使用者用系統對話框選路徑，不自動寫入、不上傳）
ipcMain.handle('catmaster:saveShareCard', async (_e, { dataUrl, suggestedName } = {}) => {
  try {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) return { ok: false, error: '分享卡資料格式不正確' };
    const buf = Buffer.from(m[1], 'base64');
    if (!buf.length || buf.length > 24 * 1024 * 1024) return { ok: false, error: '分享卡大小超出限制' };
    const safe = String(suggestedName || 'CatMaster-share.png').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').slice(0, 80) || 'CatMaster-share';
    const name = /\.png$/i.test(safe) ? safe : safe + '.png';
    const opts = { title: '儲存貓人分享卡', defaultPath: path.join(app.getPath('pictures'), name), filters: [{ name: 'PNG 圖片', extensions: ['png'] }] };
    const r = win && !win.isDestroyed() ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    await require('fs').promises.writeFile(r.filePath, buf);
    return { ok: true, path: r.filePath, bytes: buf.length };
  } catch (e) { return { ok: false, error: e.message || String(e) }; }
});
ipcMain.on('catmaster:quit', quitApp);
// CR-0040：有人再次啟動 CatMaster 時，不另開新實例，只把既有貓人叫回眼前
app.on('second-instance', () => {
  try {
    if (!win || win.isDestroyed()) return;
    if (!win.isVisible()) win.show();
    win.moveTop?.(); win.focus?.();
    win.webContents.send('ui:command', { cmd: 'alreadyRunning' });
  } catch {}
});
app.whenReady().then(() => { setupVoicePermissions(); stt.registerStt(ipcMain); createWindow(); registerVoiceHotkey(); updaterApi.start(); });
app.on('will-quit', () => { try { updaterApi.stop(); } catch {} try { globalShortcut.unregisterAll(); } catch {} try { stt.cancelStt(); } catch {} });
app.on('window-all-closed', () => app.quit());
