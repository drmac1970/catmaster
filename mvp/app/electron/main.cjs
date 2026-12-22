// CatMaster MVP 桌面殼：透明、無邊框、置頂，站在工作區（Dock / 工作列上緣）底部
// CR-0018（v0.8.0）：精簡收合式操作列、點擊穿透（透明處滑鼠穿到桌面）、角色檔案（記住最後的 VRM）、AI 對話（OpenAI-compatible）
// CR-0019（v0.9.0）：多貓收藏櫃（library:*）、內建本機免費 AI 引擎一鍵啟停（localLlm:*）、語音清單／語速、系統列 Tray、視窗位置記憶、使用者偏好（prefs:*）
const { app, BrowserWindow, screen, ipcMain, globalShortcut, session, systemPreferences } = require('electron');
const path = require('path');
if (process.env.CATMASTER_USERDATA) app.setPath('userData', process.env.CATMASTER_USERDATA); // 測試用：獨立 userData，不動正式設定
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
let win = null, trayApi = null;

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const w = 560, h = 820;
  const def = { x: workArea.x + workArea.width - w - 24, y: workArea.y + workArea.height - h, width: w, height: h };
  const rb = shellUi.restoreBounds(def); const prefs = profile.getPrefs();
  win = new BrowserWindow({
    ...rb.bounds,
    transparent: true, frame: false, hasShadow: false, resizable: true,
    alwaysOnTop: prefs.alwaysOnTop !== false, backgroundColor: '#00000000', title: 'CatMaster',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  if (prefs.alwaysOnTop !== false) win.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  shellUi.attachWindowState(win);
  try { trayApi = shellUi.setupTray(win, { getLlmStatus: localLlm.status, startLlm: localLlm.start, stopLlm: localLlm.stop, quit: () => app.quit() }); } catch (e) { console.warn('[tray] 無法建立系統列圖示：', e.message); }
  const devUrl = process.env.VITE_DEV_URL;
  if (devUrl) win.loadURL(devUrl + '?mode=desktop');
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { query: { mode: 'desktop' } });

  // 自我測試：CATMASTER_SELFTEST=輸出PNG路徑 時，等畫面穩定後擷取視窗內容並結束（不需要螢幕錄製權限）
  const selftest = process.env.CATMASTER_SELFTEST;
  win.webContents.on('console-message', (_e, level, message) => { if (selftest) console.log('[renderer]', level, message); });
  if (selftest) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const img = await win.webContents.capturePage();
      require('fs').writeFileSync(selftest, img.toPNG());
      console.log('[selftest] bounds', JSON.stringify(win.getBounds()), 'restored', rb.restored, 'workArea', JSON.stringify(screen.getPrimaryDisplay().workArea), 'alwaysOnTop', win.isAlwaysOnTop(), 'tray', trayApi ? JSON.stringify(trayApi.labels) : 'none');
      app.quit();
    }, Number(process.env.CATMASTER_SELFTEST_MS || 4000)));
  }
}

// CR-0018：點擊穿透——渲染程序判斷滑鼠在「透明處」（不在角色或操作列上）時要求穿透，forward 讓滑鼠移動事件照常送回來
ipcMain.on('win:ignoreMouse', (e, ignore) => {
  const w = BrowserWindow.fromWebContents(e.sender); if (!w || w.isDestroyed()) return;
  try { w.setIgnoreMouseEvents(!!ignore, { forward: true }); } catch {}
});
// CR-0019：渲染程序回報 UI 狀態（點擊穿透開關）→ 同步 Tray 勾選
ipcMain.on('ui:state', (_e, s = {}) => { if (trayApi && typeof s.clickThrough === 'boolean') trayApi.setClickThrough(s.clickThrough); });
// CR-0012：本機系統 TTS（真實語音對嘴用；CR-0019 加語音清單與語速）
require('./tts.cjs').registerTts(ipcMain);
// CR-0015：一鍵生成 3D 貓人（本機管線 IPC：pipeline:check / pickImage / run / cancel / readResult，事件 pipeline:progress）
require('./pipeline.cjs').registerPipeline(ipcMain);
// CR-0018：角色檔案（profile:*）與 AI 對話（llm:*）；CR-0019：收藏櫃（library:*）、偏好（prefs:*）、llm:cancel
profile.registerProfile(ipcMain);
require('./llm.cjs').registerLlm(ipcMain);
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
ipcMain.on('catmaster:quit', () => app.quit());
app.whenReady().then(() => { setupVoicePermissions(); stt.registerStt(ipcMain); createWindow(); registerVoiceHotkey(); });
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch {} try { stt.cancelStt(); } catch {} });
app.on('window-all-closed', () => app.quit());
