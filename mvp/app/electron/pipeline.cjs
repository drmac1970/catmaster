// CatMaster CR-0015：一鍵生成 3D 貓人（本機管線 IPC）
// CR-0018：成功後寫入角色檔案（profile.cjs），重開 App 自動上桌；可帶角色暱稱。
// CR-0016：新增輸入模式 photo（真實貓咪照片，完整 8 階段：0a 貓照特徵分析 → 0b 本機動漫貓人生成 → 6 階段）與 [PREVIEW] 2D 預覽事件。
// 主行程呼叫本機 run_pipeline.py（BiRefNet → TripoSG → Blender 綁骨 → 防拉伸物理骨 → 全身貼圖 → 表情），
// 解析 stdout 的 [PROGRESS]／[RESULT] 行轉成進度事件給渲染程序；跑完後把 cat_ready.vrm 位元組交給渲染程序自動載入。
// 安全：渲染程序不能指定任意路徑或指令——角色圖只能由主行程的「開啟檔案」對話框選出（或自我測試環境變數指定），
//       python 與腳本路徑只來自環境變數、設定檔或預設位置；輸出 VRM 只能讀「本次管線回報」的那一個檔。
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { app, dialog, BrowserWindow, nativeImage } = require('electron');

const HOME = os.homedir();
const DEFAULT_ROOTS = [process.env.CATMASTER_3D_ROOT, path.join(HOME, 'CatMaster-3d')].filter(Boolean);
const STAGES = [
  { key: 'bg', label: '去背（BiRefNet）', weight: 5 },
  { key: 'img2mesh', label: '圖轉 3D（TripoSG）', weight: 75 },
  { key: 'rig', label: 'Blender 綁骨與 VRM 匯出', weight: 10 },
  { key: 'rig_spring', label: '防拉伸＋物理骨', weight: 1 },
  { key: 'texture', label: '全身自動貼圖', weight: 6 },
  { key: 'expressions', label: '臉部表情圖集', weight: 3 },
];
// CR-0016：真實貓照模式多 2 個前置階段（權重依 M5 Max 實測耗時估）
const STAGES_PHOTO = [
  { key: 'photo_analyze', label: '貓照特徵分析（本機 VLM）', weight: 12 },
  { key: 'character_gen', label: '本機生成 2D 動漫貓人', weight: 18 },
  ...STAGES,
];

function readConfig() {
  try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'pipeline.json'), 'utf8')); } catch { return {}; }
}
function exe(p) { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }
function detect() {
  const cfg = readConfig();
  const roots = [cfg.root, ...DEFAULT_ROOTS].filter(Boolean);
  const pyCands = [process.env.CATMASTER_PY, cfg.python, ...roots.map((r) => path.join(r, '.venv', 'bin', 'python')), ...roots.map((r) => path.join(r, '.venv', 'Scripts', 'python.exe'))].filter(Boolean);
  const scCands = [process.env.CATMASTER_PIPELINE, cfg.script, ...roots.map((r) => path.join(r, 'pipeline', 'run_pipeline.py'))].filter(Boolean);
  const python = pyCands.find(exe) || null;
  const script = scCands.find((p) => fs.existsSync(p)) || null;
  const runsDir = script ? path.join(path.dirname(script), 'runs') : null;
  let error = null;
  if (!python) error = '找不到 3D 生成環境的 Python（預設 ~/CatMaster-3d/.venv/bin/python）。可設定環境變數 CATMASTER_PY 或 ' + path.join(app.getPath('userData'), 'pipeline.json') + '。';
  else if (!script) error = '找不到一鍵生成腳本 run_pipeline.py（預設 ~/CatMaster-3d/pipeline/run_pipeline.py）。可設定 CATMASTER_PIPELINE。';
  return { ok: !error, python, script, runsDir, error, stages: STAGES };
}

let job = null;            // { child, out, cancelled, started }
let lastResult = null;     // 最近一次成功的結果（只允許讀這個 VRM）
const allowedImages = new Set();
if (process.env.CATMASTER_E2E_IMAGE) allowedImages.add(path.resolve(process.env.CATMASTER_E2E_IMAGE));

function send(sender, ev) { if (!sender.isDestroyed()) sender.send('pipeline:progress', ev); }
function parseProgress(line) {
  const m = line.match(/^\[PROGRESS\] (.*)$/); if (!m) return null;
  const body = m[1]; const li = body.indexOf(' label='); const label = li >= 0 ? body.slice(li + 7) : '';
  const kv = {}; (li >= 0 ? body.slice(0, li) : body).split(/\s+/).forEach((t) => { const i = t.indexOf('='); if (i > 0) kv[t.slice(0, i)] = t.slice(i + 1); });
  const [stage, total] = String(kv.stage || '0/0').split('/').map(Number);
  return { type: 'progress', stage, total, status: kv.status, elapsed: Number(kv.elapsed || 0), key: kv.key, frac: kv.frac != null ? Number(kv.frac) : null, label };
}

function registerPipeline(ipcMain) {
  // 關閉 App 時一併停止仍在執行的生成工作（整個行程群組）
  app.on('before-quit', () => { if (job) { try { job.cancelled = true; if (process.platform !== 'win32') process.kill(-job.child.pid, 'SIGTERM'); else job.child.kill(); } catch {} } });
  ipcMain.handle('pipeline:check', () => { const d = detect(); const c2a = d.script ? path.join(path.dirname(d.script), 'cat2anime') : null;
    const photoOk = !!(c2a && exe(path.join(c2a, '.venv', 'bin', 'python')) && fs.existsSync(path.join(c2a, 'cat_photo_to_anime.py')));
    return { ok: d.ok, error: d.error, python: d.python, script: d.script, stages: STAGES, stagesPhoto: STAGES_PHOTO, photoOk, running: !!job }; });

  ipcMain.handle('pipeline:pickImage', async (e, opts = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { title: opts.mode === 'photo' ? '選擇一張真實貓咪照片（看得清楚臉與毛色）' : '選擇一張貓人角色圖（全身、正面、有穿衣服）', properties: ['openFile'], filters: [{ name: '圖片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'heic', 'bmp'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    const p = path.resolve(r.filePaths[0]); allowedImages.add(p);
    return { ok: true, path: p, name: path.basename(p), preview: previewOf(p) };
  });
  // CR-0031：多張貓照（1–5 張）一次選取，交給渲染程序做多數決投票分析
  ipcMain.handle('pipeline:pickImages', async (e, opts = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const max = Math.max(1, Math.min(5, Number(opts.max) || 5));
    const r = await dialog.showOpenDialog(win, { title: '選擇 1–' + max + ' 張真實貓咪照片（不同角度／光線更好）', properties: ['openFile', 'multiSelections'], filters: [{ name: '貓咪照片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'bmp'] }] });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true, images: [] };
    const images = r.filePaths.slice(0, max).map((fp) => { const p = path.resolve(fp); allowedImages.add(p); return { ok: true, path: p, name: path.basename(p), preview: previewOf(p) }; });
    return { ok: true, images, count: images.length };
  });
  // 自我測試：回傳環境變數指定的圖（不開對話框）
  ipcMain.handle('pipeline:selftestImage', () => {
    const p = process.env.CATMASTER_E2E_IMAGE; if (!p) return { ok: false };
    const rp = path.resolve(p); return { ok: true, path: rp, name: path.basename(rp), preview: previewOf(rp), mode: process.env.CATMASTER_E2E_INPUT_TYPE || null, gender: process.env.CATMASTER_E2E_GENDER || null };
  });

  ipcMain.handle('pipeline:run', async (e, { imagePath, reuse3d, inputType, gender, nickname } = {}) => {
    if (job) return { ok: false, error: '已有一個生成工作在執行中' };
    const d = detect(); if (!d.ok) return { ok: false, error: d.error };
    const img = path.resolve(String(imagePath || ''));
    if (!allowedImages.has(img) || !fs.existsSync(img)) return { ok: false, error: '請先用「選擇角色圖」挑一張圖片' };
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
    const base = path.basename(img).replace(/\.[^.]+$/, '').replace(/[^\w\u3400-\u9fff-]+/g, '_').slice(0, 40) || 'cat';
    const out = process.env.CATMASTER_E2E_OUT ? path.resolve(process.env.CATMASTER_E2E_OUT) : path.join(d.runsDir, 'APP_' + base + '_' + stamp);
    if (fs.existsSync(out) && fs.readdirSync(out).length) return { ok: false, error: '輸出資料夾已存在且非空，不覆蓋：' + out };
    const mode = inputType === 'photo' ? 'photo' : 'character';   // CR-0016：只接受白名單值
    const g = ['female', 'male'].includes(gender) ? gender : 'auto';
    const args = [d.script, img, '--out', out, '--name', 'cat', '--reuse-3d', reuse3d === 'never' ? 'never' : 'auto', '--input-type', mode, '--gender', g];
    const child = spawn(d.python, args, { cwd: path.dirname(d.script), detached: process.platform !== 'win32', env: { ...process.env, PYTHONUNBUFFERED: '1' } });
    const sender = e.sender; const started = Date.now();
    job = { child, out, cancelled: false, started };
    send(sender, { type: 'start', out, image: img, mode, stages: mode === 'photo' ? STAGES_PHOTO : STAGES });
    let buf = ''; let result = null; const tail = [];
    const onData = (chunk) => {
      buf += chunk.toString('utf8'); let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
        if (!line) continue;
        tail.push(line); if (tail.length > 40) tail.shift();
        const p = parseProgress(line); if (p) { send(sender, p); continue; }
        if (line.startsWith('[RESULT] ')) { try { result = JSON.parse(line.slice(9)); } catch {} continue; }
        // CR-0016：0b 生成的 2D 動漫貓人預覽（只接受本次輸出資料夾內的檔案）
        if (line.startsWith('[PREVIEW] ')) { const pp = path.resolve(line.slice(10).trim()); if (pp.startsWith(out + path.sep) && fs.existsSync(pp)) send(sender, { type: 'preview', path: pp, dataUrl: previewOf(pp) }); continue; }
        send(sender, { type: 'log', line: line.slice(0, 300) });
      }
    };
    child.stdout.on('data', onData); child.stderr.on('data', onData);
    return await new Promise((resolve) => {
      child.on('error', (err) => { job = null; const r = { ok: false, error: '無法啟動 Python：' + err.message }; send(sender, { type: 'result', ...r }); resolve(r); });
      child.on('close', (code, signal) => {
        const cancelled = job?.cancelled; job = null;
        let r;
        if (cancelled) r = { ok: false, cancelled: true, out, error: '已取消' };
        else if (code === 0 && result?.ok && result.final_vrm && fs.existsSync(result.final_vrm)) { r = { ...result, ok: true, wallSeconds: (Date.now() - started) / 1000 }; lastResult = r; require('./profile.cjs').rememberResult(r, { nickname, gender: g, image: img }); }   // CR-0018：記住最後的 VRM 與角色
        else r = { ok: false, out, code, signal, error: (result && result.error) || ('生成失敗（代碼 ' + code + '）'), tail: tail.slice(-8) };
        send(sender, { type: 'result', ...r }); resolve(r);
      });
    });
  });

  ipcMain.handle('pipeline:cancel', () => {
    if (!job) return { ok: false };
    job.cancelled = true;
    try { if (process.platform !== 'win32') process.kill(-job.child.pid, 'SIGTERM'); else job.child.kill(); } catch { try { job.child.kill('SIGTERM'); } catch {} }
    const c = job.child; setTimeout(() => { try { if (c.exitCode === null) { if (process.platform !== 'win32') process.kill(-c.pid, 'SIGKILL'); else c.kill('SIGKILL'); } } catch {} }, 8000);
    return { ok: true };
  });

  ipcMain.handle('pipeline:readResult', () => {
    if (!lastResult?.final_vrm) return { ok: false, error: '還沒有生成結果' };
    const bytes = fs.readFileSync(lastResult.final_vrm);
    return { ok: true, name: path.basename(path.dirname(lastResult.final_vrm)) + '/' + path.basename(lastResult.final_vrm), path: lastResult.final_vrm, md5: lastResult.md5, bytes };
  });
}

function previewOf(p) {
  try {
    // CR-0024：優先用 Electron nativeImage 縮放至 1024px 內（支援 >8MB 高解析手機原照與 HEIC，絕不回傳 null！）
    if (nativeImage && typeof nativeImage.createFromPath === 'function') {
      let im = nativeImage.createFromPath(p);
      if (im && !im.isEmpty()) {
        const sz = im.getSize();
        const maxSide = Math.max(sz.width || 0, sz.height || 0);
        if (maxSide > 1024) {
          im = sz.width >= sz.height ? im.resize({ width: 1024 }) : im.resize({ height: 1024 });
        }
        return 'data:image/jpeg;base64,' + im.toJPEG(90).toString('base64');
      }
    }
    const st = fs.statSync(p);
    if (st.size > 32 * 1024 * 1024) return null;
    const ext = path.extname(p).slice(1).toLowerCase();
    const mime = ext === 'jpg' ? 'jpeg' : (ext || 'jpeg');
    return 'data:image/' + mime + ';base64,' + fs.readFileSync(p).toString('base64');
  } catch { return null; }
}

module.exports = { registerPipeline, detect, parseProgress, STAGES, STAGES_PHOTO };
