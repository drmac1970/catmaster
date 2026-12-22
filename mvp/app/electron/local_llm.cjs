// CatMaster CR-0019（v0.9.0）：內建「本機免費 AI 引擎」管理器——一鍵啟停 Mac 本機 mlx_vlm.server（Apache-2.0）
// - 預設不自動啟動（不佔記憶體）；使用者按「啟動本機免費 AI」才以子行程（獨立行程群組）啟動在 127.0.0.1:8080。
// - 輪詢 /v1/models 確認就緒；狀態以事件 localLlm:status 推送給所有視窗：stopped / starting / ready / error（＋中文狀態文字）。
// - App 結束（before-quit / will-quit / process exit）時自動 SIGTERM 整個行程群組，必要時 SIGKILL，絕不留孤兒程序。
// - 若 8080 已有別人開的相容伺服器，只「借用」不接管（停止鍵不會去殺不是我們開的程序）。
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { app, BrowserWindow } = require('electron');

const HOME = os.homedir();
const HOST = '127.0.0.1', PORT = Number(process.env.CATMASTER_LLM_PORT || 8080);
const MODEL = process.env.CATMASTER_LLM_MODEL || 'mlx-community/Qwen3-VL-8B-Instruct-4bit';
const BASE = 'http://' + HOST + ':' + PORT + '/v1';
const START_TIMEOUT_MS = 300000;
function pythonPath() {
  const c = [process.env.CATMASTER_LLM_PY, path.join(HOME, 'CatMaster-3d', 'pipeline', 'cat2anime', '.venv', 'bin', 'python')].filter(Boolean);
  return c.find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || null;
}
function modelCached() { return fs.existsSync(path.join(HOME, '.cache', 'huggingface', 'hub', 'models--' + MODEL.replace('/', '--'))); }

let child = null, owned = false, st = { state: 'stopped', text: '本機免費 AI 未啟動（不佔記憶體）', model: MODEL, baseUrl: BASE, port: PORT };
let startedAt = 0, pollTimer = null, logFile = null, stopping = null, quitting = false;
function broadcast() { for (const w of BrowserWindow.getAllWindows()) { try { if (!w.isDestroyed()) w.webContents.send('localLlm:status', status()); } catch {} } }
function set(state, text, extra = {}) { st = { ...st, state, text, ...extra, at: Date.now() }; broadcast(); try { onChange && onChange(status()); } catch {} }
let onChange = null;
function status() { return { ...st, owned, pid: child?.pid || null, python: !!pythonPath(), cached: modelCached(), elapsedSec: startedAt && st.state === 'starting' ? (Date.now() - startedAt) / 1000 : st.elapsedSec || null }; }
async function probe(ms = 1500) {
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(BASE + '/models', { signal: ac.signal }); if (!r.ok) return { ok: false, status: r.status }; const j = await r.json().catch(() => null); return { ok: true, models: Array.isArray(j?.data) ? j.data.map((m) => m.id) : [] }; }
  catch (e) { return { ok: false, error: String(e?.cause?.code || e?.name || e) }; } finally { clearTimeout(tm); }
}
function tail(n = 6) { try { return fs.readFileSync(logFile, 'utf8').split('\n').filter((l) => l.trim() && !/Redirects are currently not supported/.test(l)).slice(-n); } catch { return []; } }

async function start() {
  if (st.state === 'starting' || st.state === 'ready') return status();
  if (stopping) await stopping;
  const pre = await probe(1200);
  if (pre.ok) { owned = false; set('ready', '偵測到 8080 已有本機 AI 伺服器在執行（借用中，停止鍵不會關閉它）', { elapsedSec: 0, external: true }); return status(); }
  const py = pythonPath();
  if (!py) { set('error', '找不到本機 AI 的 Python 環境（~/CatMaster-3d/pipeline/cat2anime/.venv）'); return status(); }
  logFile = path.join(app.getPath('userData'), 'local-llm.log');
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const fd = fs.openSync(logFile, 'w');
  const env = { ...process.env, PYTHONUNBUFFERED: '1', TOKENIZERS_PARALLELISM: 'false' };
  if (modelCached()) env.HF_HUB_OFFLINE = '1';
  startedAt = Date.now(); owned = true;
  set('starting', '本機免費 AI 啟動中…（載入 Qwen3-VL-8B 模型，首次約 10–60 秒）', { elapsedSec: 0, external: false });
  try {
    child = spawn(py, ['-m', 'mlx_vlm.server', '--host', HOST, '--port', String(PORT), '--model', MODEL], { env, detached: process.platform !== 'win32', stdio: ['ignore', fd, fd] });
  } catch (e) { fs.closeSync(fd); child = null; owned = false; set('error', '無法啟動本機 AI：' + e.message); return status(); }
  fs.closeSync(fd);
  const me = child;
  me.on('exit', (code, signal) => {
    if (child !== me) return; child = null; owned = false; clearInterval(pollTimer);
    if (stopping || quitting) return;
    set('error', '本機 AI 已意外結束（代碼 ' + (code ?? signal) + '）' + (tail(2).length ? '：' + tail(2).join(' ').slice(0, 160) : ''));
  });
  me.on('error', (e) => { if (child === me) { child = null; owned = false; set('error', '本機 AI 啟動失敗：' + e.message); } });
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    if (child !== me || st.state !== 'starting') { clearInterval(pollTimer); return; }
    const r = await probe(1500);
    const sec = (Date.now() - startedAt) / 1000;
    if (r.ok) { clearInterval(pollTimer); set('ready', '本機免費 AI 就緒（啟動 ' + sec.toFixed(1) + ' 秒・Qwen3-VL-8B・不上網、成本 0）', { elapsedSec: sec, startSec: sec, models: r.models }); return; }
    if (Date.now() - startedAt > START_TIMEOUT_MS) { clearInterval(pollTimer); set('error', '本機 AI 等了 ' + Math.round(START_TIMEOUT_MS / 1000) + ' 秒仍未就緒'); stop(); return; }
    st.elapsedSec = sec; st.text = '本機免費 AI 啟動中…已 ' + Math.round(sec) + ' 秒'; broadcast();
  }, 1000);
  return status();
}
function killGroup(c, sig) { try { if (process.platform !== 'win32') process.kill(-c.pid, sig); else c.kill(sig); } catch { try { c.kill(sig); } catch {} } }
function stop() {
  clearInterval(pollTimer);
  if (!child) {
    if (st.state === 'ready' && !owned) { set('stopped', '已停止使用（8080 的伺服器不是 CatMaster 開的，未關閉它）'); return Promise.resolve(status()); }
    set('stopped', '本機免費 AI 未啟動（不佔記憶體）'); return Promise.resolve(status());
  }
  if (stopping) return stopping;
  const c = child; set('stopping', '正在停止本機免費 AI…');
  stopping = new Promise((resolve) => {
    let done = false; const t0 = Date.now();
    const fin = () => { if (done) return; done = true; clearTimeout(k); child = null; owned = false; stopping = null; set('stopped', '本機免費 AI 已停止（記憶體已釋放，' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒）', { elapsedSec: null }); resolve(status()); };
    c.once('exit', fin);
    killGroup(c, 'SIGTERM');
    const k = setTimeout(() => { killGroup(c, 'SIGKILL'); setTimeout(fin, 800); }, 6000);
    if (c.exitCode !== null || c.signalCode) fin();
  });
  return stopping;
}
function stopSync() { if (child) { const c = child; killGroup(c, 'SIGTERM'); setTimeout(() => killGroup(c, 'SIGKILL'), 1500).unref?.(); } }

function registerLocalLlm(ipcMain, opts = {}) {
  onChange = opts.onChange || null;
  ipcMain.handle('localLlm:status', async () => {
    if (!child && st.state !== 'starting') { const r = await probe(800); if (r.ok && st.state !== 'ready') { owned = false; set('ready', '偵測到 8080 已有本機 AI 伺服器在執行（借用中）', { external: true }); } else if (!r.ok && st.state === 'ready' && !owned) set('stopped', '本機免費 AI 未啟動（不佔記憶體）'); }
    return status();
  });
  ipcMain.handle('localLlm:start', () => start());
  ipcMain.handle('localLlm:stop', () => stop());
  // App 結束時一定收掉子行程
  app.on('before-quit', (e) => {
    if (!child || quitting) return;
    quitting = true; e.preventDefault();
    stop().finally(() => setImmediate(() => app.quit()));
  });
  app.on('will-quit', () => stopSync());
  process.on('exit', () => { if (child) { try { process.kill(-child.pid, 'SIGKILL'); } catch {} } });
}
module.exports = { registerLocalLlm, start, stop, status, BASE, MODEL, PORT };
