// CR-0048（v1.21.5）：自動更新（electron-updater，GitHub Releases 通道）
// - 啟動後自動檢查最新版（GitHub /releases/latest 的 latest-mac.yml / latest.yml），有新版本就在背景下載；
//   下載完成後於下次結束 App 時自動安裝，或由使用者按「立即重新啟動並更新」。
// - 進階設定可關閉／打開自動更新（prefs.autoUpdate，預設 true）；關閉後不自動檢查、不自動安裝，仍可手動檢查。
// - 更新檔的 SHA-512 由 electron-updater 依通道描述檔驗證；macOS 由 Squirrel.Mac 驗證 Developer ID 簽章後才替換 App。
// - 開發模式（未打包）與 Windows 免安裝版（Portable）不自動更新。
const INITIAL_DELAY_MS = 6000;      // 啟動後等 App 安定再檢查
const INTERVAL_MS = 6 * 60 * 60 * 1000; // 執行中每 6 小時再檢查一次
const RETRY_MS = 30 * 60 * 1000;    // 檢查失敗（例如離線、Release 尚未上傳完）30 分鐘後重試

function cleanError(e) {
  let msg = String((e && (e.message || e.error || e)) || '').replace(/\s+/g, ' ').trim();
  // 不要把任何本機路徑或 token 帶到畫面
  msg = msg.replace(/https?:\/\/\S+/g, (u) => u.split('?')[0]).slice(0, 180);
  return msg || '未知錯誤';
}

function createUpdater({ app, autoUpdater, profile, platform = process.platform, env = process.env, isPackaged, timers = true, log = console } = {}) {
  const currentVersion = String((app && app.getVersion && app.getVersion()) || '0.0.0');
  const listeners = new Set();
  const state = {
    enabled: true,
    supported: true,
    reason: null,            // 'dev' | 'portable' | 'platform' | null
    platform,
    currentVersion,
    status: 'idle',          // idle | disabled | checking | downloading | downloaded | up-to-date | error | unsupported
    availableVersion: null,  // 下載中／已下載的版本
    downloadedVersion: null,
    percent: 0,
    error: null,
    checkedAt: null,
  };
  let started = false;
  let timer = null;
  let attached = false;
  let updater = autoUpdater || null;

  function snapshot() { return JSON.parse(JSON.stringify(state)); }
  function emit() {
    const s = snapshot();
    for (const cb of listeners) { try { cb(s); } catch {} }
    return s;
  }
  function set(patch) { Object.assign(state, patch); return emit(); }
  function clearTimer() { if (timer) { clearTimeout(timer); timer = null; } }

  function schedule(ms) {
    clearTimer();
    if (!timers || !state.enabled || !state.supported) return;
    timer = setTimeout(() => { timer = null; runAutoCheck().catch(() => {}); }, ms);
    if (timer.unref) timer.unref();
  }

  function resolveSupport() {
    if (platform !== 'darwin' && platform !== 'win32') return { supported: false, reason: 'platform' };
    if (platform === 'win32' && env.PORTABLE_EXECUTABLE_DIR) return { supported: false, reason: 'portable' };
    if (!isPackaged && env.CATMASTER_UPDATE_FORCE !== '1') return { supported: false, reason: 'dev' };
    return { supported: true, reason: null };
  }

  function ensureUpdater() {
    if (updater) return updater;
    try {
      ({ autoUpdater: updater } = require('electron-updater'));
    } catch (e) {
      log.warn('[update] electron-updater 無法載入：', e && e.message);
      return null;
    }
    return updater;
  }

  function attach() {
    if (attached || !updater) return;
    attached = true;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = state.enabled;
    updater.allowPrerelease = false;
    updater.allowDowngrade = false;
    updater.logger = {
      info: (...a) => log.log('[update]', ...a),
      warn: (...a) => log.warn('[update]', ...a),
      error: (...a) => log.error('[update]', ...a),
      debug: () => {},
    };
    if (env.CATMASTER_UPDATE_FEED_URL) {
      // 僅供測試：改用自訂的一般 HTTP 通道（不影響正式使用 GitHub Releases 的內建設定）
      try { updater.setFeedURL({ provider: 'generic', url: env.CATMASTER_UPDATE_FEED_URL }); } catch (e) { log.warn('[update] setFeedURL:', e && e.message); }
    }
    const on = (name, fn) => updater.on(name, (...a) => { try { fn(...a); } catch (e) { log.warn('[update] handler', name, e && e.message); } });
    on('checking-for-update', () => set({ status: 'checking', error: null }));
    on('update-available', (info) => set({ status: 'downloading', availableVersion: (info && info.version) || null, percent: 0, error: null }));
    on('download-progress', (p) => set({ status: 'downloading', percent: Math.max(0, Math.min(100, Math.round(Number(p && p.percent) || 0))) }));
    on('update-not-available', () => { clearTimer(); set({ status: 'up-to-date', availableVersion: null, percent: 0, error: null, checkedAt: Date.now() }); schedule(INTERVAL_MS); });
    on('update-downloaded', (info) => {
      clearTimer();
      const v = (info && info.version) || state.availableVersion || null;
      set({ status: 'downloaded', availableVersion: v, downloadedVersion: v, percent: 100, error: null, checkedAt: Date.now() });
    });
    on('error', (err) => {
      set({ status: 'error', error: cleanError(err), checkedAt: Date.now() });
      schedule(RETRY_MS);
    });
  }

  function configure(updaterInstance) {
    updater = updaterInstance || ensureUpdater();
    if (updater) attach();
  }

  async function checkNow({ manual = false } = {}) {
    if (!state.supported) return snapshot();
    if (!manual && !state.enabled) return set({ status: 'disabled' });
    if (!updater) { const u = ensureUpdater(); if (!u) return set({ status: 'error', error: '更新元件無法載入', checkedAt: Date.now() }); configure(u); }
    if (state.status === 'checking' || state.status === 'downloading') return snapshot();
    clearTimer();
    set({ status: 'checking', error: null });
    try {
      const r = await updater.checkForUpdates();
      // 若通道沒有提供更新（有些平台會直接回 null）也要有清楚的狀態
      if (r == null && (state.status === 'checking' || state.status === 'idle')) set({ status: 'up-to-date', error: null, checkedAt: Date.now() });
    } catch (e) {
      // 多數錯誤也會觸發 'error' 事件；這裡保底處理
      if (state.status !== 'error') {
        set({ status: 'error', error: cleanError(e), checkedAt: Date.now() });
        schedule(RETRY_MS);
      }
    }
    return snapshot();
  }

  async function runAutoCheck() {
    if (!state.enabled) return snapshot();
    // 已下載好更新就不必再查，等使用者結束 App 或按立即重啟
    if (state.status === 'downloaded') return snapshot();
    return checkNow({ manual: false });
  }

  function start() {
    if (started) return snapshot();
    started = true;
    const prefs = (profile && profile.getPrefs && profile.getPrefs()) || {};
    state.enabled = prefs.autoUpdate !== false;
    const sup = resolveSupport();
    state.supported = sup.supported;
    state.reason = sup.reason;
    if (!sup.supported) {
      state.status = 'unsupported';
      return emit();
    }
    configure();
    if (!updater) { state.supported = false; state.reason = 'component'; state.status = 'unsupported'; return emit(); }
    updater.autoInstallOnAppQuit = state.enabled;
    if (!state.enabled) { state.status = 'disabled'; return emit(); }
    schedule(INITIAL_DELAY_MS);
    return emit();
  }

  function stop() { clearTimer(); }

  async function setEnabled(enabled) {
    const on = !!enabled;
    state.enabled = on;
    try { if (profile && profile.setPrefs) profile.setPrefs({ autoUpdate: on }); } catch (e) { log.warn('[update] 儲存設定失敗：', e && e.message); }
    if (updater) updater.autoInstallOnAppQuit = on;
    clearTimer();
    if (!state.supported) return emit();
    if (!on) {
      if (state.status !== 'downloaded' && state.status !== 'downloading' && state.status !== 'checking') state.status = 'disabled';
      return emit();
    }
    if (state.status === 'downloaded' || state.status === 'checking' || state.status === 'downloading') return emit();
    return checkNow({ manual: false });
  }

  function install() {
    if (!updater || state.status !== 'downloaded') return { ok: false, error: '目前沒有已下載的更新' };
    // 由使用者明確按下「立即重新啟動並更新」：即使自動更新已關閉也照做
    setImmediate(() => { try { updater.quitAndInstall(false, true); } catch (e) { log.error('[update] quitAndInstall 失敗：', e && e.message); } });
    return { ok: true };
  }

  function onState(cb) { listeners.add(cb); return () => listeners.delete(cb); }

  return {
    start, stop, setEnabled, install, checkNow, configure, snapshot,
    getState: snapshot, onState, _runAutoCheck: runAutoCheck, _schedule: schedule,
  };
}

// Electron 主行程註冊：IPC + 事件轉送
function registerUpdater(ipcMain, { getWindow, profile } = {}) {
  const { app } = require('electron');
  const inst = createUpdater({ app, profile, isPackaged: app.isPackaged });
  // 狀態轉送給畫面；下載完成時另外送 updateReady 讓貓人冒氣泡提示
  let lastStatus = null;
  inst.onState((s) => {
    const w = typeof getWindow === 'function' ? getWindow() : null;
    const alive = w && !w.isDestroyed();
    if (alive) { try { w.webContents.send('update:status', s); } catch {} }
    if (alive && s.status === 'downloaded' && lastStatus !== 'downloaded') {
      try { w.webContents.send('ui:command', { cmd: 'updateReady', version: s.downloadedVersion || s.availableVersion || '' }); } catch {}
    }
    lastStatus = s.status;
  });
  ipcMain.handle('update:get', () => ({ ok: true, state: inst.getState() }));
  ipcMain.handle('update:check', async () => ({ ok: true, state: await inst.checkNow({ manual: true }) }));
  ipcMain.handle('update:setEnabled', async (_e, { enabled } = {}) => ({ ok: true, state: await inst.setEnabled(!!enabled) }));
  ipcMain.handle('update:install', () => {
    const r = inst.install();
    return { ...r, state: inst.getState() };
  });
  return inst;
}

module.exports = { createUpdater, registerUpdater, INITIAL_DELAY_MS, INTERVAL_MS, RETRY_MS };
