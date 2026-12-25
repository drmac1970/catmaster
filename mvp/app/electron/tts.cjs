// CatMaster CR-0024：本機自然 AI 神經語音（Sherpa-ONNX Kokoro-82M，Apache-2.0）＋ macOS 系統語音自動回退
// CatMaster CR-0038（v1.15.0）：預設改走 BlueMagpie-TTS（OpenFormosa，Apache-2.0；台灣口音、中英夾雜）。
//   依貓咪性別（公貓→男聲、母貓→女聲）自動挑選語者向量；進階設定可指定任一聲線、Kokoro 或系統語音。
//   回退鏈：BlueMagpie-TTS（就緒時）→ Kokoro-82M → macOS 系統語音。全程本機運算、不上網、成本 0。
//   授權備註：BlueMagpie-TTS 內附在 Hugging Face checkpoints/ 的語者向量僅限研究用途，本 App 完全不使用、
//   也不下載它們；預設女聲／男聲是我們以 Apache-2.0 的 Kokoro 合成語音當參考音、自行用 BlueMagpie 官方
//   extract_speaker_centroid 抽出的向量（electron/voices/bluemagpie/），可商用；使用者也可自備已授權聲線。
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');

const KOKORO_VOICES = [
  { name: 'kokoro:zf_xiaobei',  sid: 45, lang: 'zh_CN', gender: 'female', engine: 'kokoro', label: '✨ 小貝・甜美活潑女聲（AI 自然語音）' },
  { name: 'kokoro:zf_xiaoni',   sid: 46, lang: 'zh_CN', gender: 'female', engine: 'kokoro', label: '✨ 小妮・溫柔清亮女聲（AI 自然語音）' },
  { name: 'kokoro:zf_xiaoxiao', sid: 47, lang: 'zh_CN', gender: 'female', engine: 'kokoro', label: '✨ 曉曉・自然知性女聲（AI 自然語音）' },
  { name: 'kokoro:zf_xiaoyi',   sid: 48, lang: 'zh_CN', gender: 'female', engine: 'kokoro', label: '✨ 曉藝・輕快可愛女聲（AI 自然語音）' },
  { name: 'kokoro:zm_yunxi',    sid: 50, lang: 'zh_CN', gender: 'male',   engine: 'kokoro', label: '✨ 雲希・清爽少年男聲（AI 自然語音）' },
  { name: 'kokoro:zm_yunjian',  sid: 49, lang: 'zh_CN', gender: 'male',   engine: 'kokoro', label: '✨ 雲健・沉穩紳士男聲（AI 自然語音）' },
  { name: 'kokoro:zm_yunxia',   sid: 51, lang: 'zh_CN', gender: 'male',   engine: 'kokoro', label: '✨ 雲夏・溫暖陽光男聲（AI 自然語音）' },
  { name: 'kokoro:zm_yunyang',  sid: 52, lang: 'zh_CN', gender: 'male',   engine: 'kokoro', label: '✨ 雲揚・自然敘事男聲（AI 自然語音）' },
  { name: 'kokoro:af_heart',    sid: 3,  lang: 'en_US', gender: 'female', engine: 'kokoro', label: '✨ Heart・自然美式女聲（AI 自然語音）' },
  { name: 'kokoro:am_michael',  sid: 16, lang: 'en_US', gender: 'male',   engine: 'kokoro', label: '✨ Michael・自然美式男聲（AI 自然語音）' },
];

// CR-0038：BlueMagpie-TTS 預設聲線（語者向量都由 Kokoro-82M Apache-2.0 合成語音抽出，不含研究限定向量）
// file 相對於 electron/voices/bluemagpie/；gender 用於「自動」依貓咪性別挑聲線；autoDefault=true 為該性別預設。
const BLUEMAGPIE_VOICES = [
  { id: 'xiaobei', file: 'xiaobei.pt', name: 'bluemagpie:xiaobei', gender: 'female', engine: 'bluemagpie', autoDefault: true,  label: '🐦 小貝・台灣甜美女生（BlueMagpie-TTS 預設女聲）' },
  { id: 'xiaoni',  file: 'xiaoni.pt',  name: 'bluemagpie:xiaoni',  gender: 'female', engine: 'bluemagpie', autoDefault: false, label: '🐦 小妮・台灣溫柔女生（BlueMagpie-TTS）' },
  { id: 'yunjian', file: 'yunjian.pt', name: 'bluemagpie:yunjian', gender: 'male',   engine: 'bluemagpie', autoDefault: true,  label: '🐦 雲健・台灣沉穩男生（BlueMagpie-TTS 預設男聲）' },
  { id: 'yunyang', file: 'yunyang.pt', name: 'bluemagpie:yunyang', gender: 'male',   engine: 'bluemagpie', autoDefault: false, label: '🐦 雲揚・台灣陽光青年（BlueMagpie-TTS）' },
];
// 封裝後（asar）__dirname 位於 app.asar 內；外部 Python worker 與聲線向量必須指向 app.asar.unpacked 的實體檔案
function externalPath(p) { return String(p).replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked'); }
const BM_BUNDLED_DIR = externalPath(path.join(__dirname, 'voices', 'bluemagpie'));
const BM_VOICE_PREFIX = 'bluemagpie:';
const BM_USER_PREFIX = 'bluemagpie:u:';

const HOME = os.homedir();
function detectBluemagpie() {
  const py = process.env.CATMASTER_BM_PY || path.join(HOME, 'CatMaster-3d', 'bluemagpie-venv', 'bin', 'python');
  const modelDir = process.env.CATMASTER_BM_MODEL || path.join(HOME, 'CatMaster-3d', 'tts-models', 'BlueMagpie-TTS');
  const worker = externalPath(path.join(__dirname, 'tts_bluemagpie_worker.py'));
  const hasModel = fs.existsSync(path.join(modelDir, 'pytorch_model.bin')) && fs.existsSync(path.join(modelDir, 'audiovae.pth'));
  const ok = fs.existsSync(py) && hasModel && fs.existsSync(worker);
  return { ok, py, modelDir, worker, hasModel, hasPy: fs.existsSync(py) };
}
function bmUserVoiceDir() { return process.env.CATMASTER_BM_VOICES || path.join(HOME, 'CatMaster-3d', 'tts-voices'); }

function listBluemagpieVoices() {
  const d = detectBluemagpie();
  const out = [];
  for (const v of BLUEMAGPIE_VOICES) {
    const file = path.join(BM_BUNDLED_DIR, v.file);
    if (fs.existsSync(file)) out.push({ ...v, file, custom: false });
  }
  // CR-0038：使用者自訂聲線（~/CatMaster-3d/tts-voices/<id>.pt，可附 <id>.json 標示名稱與性別）
  try {
    const dir = bmUserVoiceDir();
    if (d.ok && fs.existsSync(dir)) {
      for (const fn of fs.readdirSync(dir).sort()) {
        if (!fn.endsWith('.pt')) continue;
        const id = fn.slice(0, -3).replace(/[^a-zA-Z0-9_.-]/g, '_');
        let meta = {};
        try { meta = JSON.parse(fs.readFileSync(path.join(dir, fn.slice(0, -3) + '.json'), 'utf8')) || {}; } catch {}
        const gender = ['female', 'male'].includes(meta.gender) ? meta.gender : 'any';
        const disp = String(meta.name || fn.slice(0, -3)).slice(0, 24);
        out.push({ id: 'u:' + id, file: path.join(dir, fn), name: BM_USER_PREFIX + id, gender, engine: 'bluemagpie', autoDefault: false, custom: true, label: '🎤 自訂：' + disp + '（BlueMagpie-TTS）' });
      }
    }
  } catch {}
  return out;
}
function pickBluemagpieVoice(gender = 'female', ageStage = 'young') {
  const list = listBluemagpieVoices();
  const g = gender === 'male' ? 'male' : 'female';
  const pool = list.filter((v) => !v.custom && v.gender === g);
  const def = pool.find((v) => v.autoDefault) || pool[0];
  if (def) return def;
  return list.find((v) => v.gender === g) || list[0] || null;
}

// ---------- BlueMagpie-TTS 常駐溫啟動 worker ----------
let bmProc = null;
let bmReady = null;
let bmBuf = '';
let bmSeq = 0;
let bmErrTail = '';
let bmIdleTimer = 0;
const bmPending = new Map();
const BM_IDLE_MS = process.env.CATMASTER_BM_IDLE_MS != null ? Math.max(0, Number(process.env.CATMASTER_BM_IDLE_MS) || 0) : 15 * 60 * 1000;

function armBmIdle() {
  clearTimeout(bmIdleTimer);
  if (!BM_IDLE_MS) return;
  bmIdleTimer = setTimeout(() => { stopBmWorker('idle'); }, BM_IDLE_MS);
  if (bmIdleTimer.unref) bmIdleTimer.unref();
}
function stopBmWorker(reason = 'stop') {
  clearTimeout(bmIdleTimer);
  if (bmProc) {
    try { bmProc.kill('SIGTERM'); } catch {}
    bmProc = null;
  }
  bmReady = null;
  bmBuf = '';
  for (const [, p] of bmPending) p.reject(new Error('BlueMagpie worker 已關閉（' + reason + '）'));
  bmPending.clear();
}
function ensureBmWorker() {
  if (bmReady && bmProc && bmProc.exitCode === null) return bmReady;
  const d = detectBluemagpie();
  if (!d.ok) return Promise.reject(new Error('本機 BlueMagpie-TTS 尚未就緒（請先執行 tools/setup-bluemagpie.sh）'));
  stopBmWorker('restart');
  bmErrTail = '';
  const child = spawn(d.py, ['-u', d.worker, d.modelDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, PYTHONUNBUFFERED: '1', TQDM_DISABLE: '1', TOKENIZERS_PARALLELISM: 'false' },
  });
  bmProc = child;
  bmReady = new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, arg) => { if (done) return; done = true; clearTimeout(timer); fn(arg); };
    const timer = setTimeout(() => { stopBmWorker('startup-timeout'); finish(reject, new Error('BlueMagpie-TTS 模型載入逾時（180 秒）')); }, 180000);
    child.stdout.on('data', (chunk) => {
      bmBuf += chunk.toString('utf8');
      let i;
      while ((i = bmBuf.indexOf('\n')) >= 0) {
        const line = bmBuf.slice(0, i).trim();
        bmBuf = bmBuf.slice(i + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.ready === true) { finish(resolve, msg); continue; }
        if (msg.ready === false) {
          const err = new Error('BlueMagpie-TTS 模型載入失敗：' + (msg.error || '未知錯誤'));
          stopBmWorker('load-failed');
          finish(reject, err);
          continue;
        }
        const p = bmPending.get(msg.id);
        if (p) {
          bmPending.delete(msg.id);
          if (msg.ok) p.resolve(msg);
          else p.reject(new Error(msg.error || 'BlueMagpie-TTS 合成失敗'));
        }
      }
    });
    child.stderr.on('data', (chunk) => { bmErrTail = (bmErrTail + chunk.toString('utf8')).slice(-800); });
    child.on('error', (err) => { stopBmWorker('spawn-error'); finish(reject, new Error('無法啟動 BlueMagpie-TTS：' + err.message)); });
    child.on('close', (code) => {
      const tail = bmErrTail.trim().split('\n').slice(-2).join(' ').slice(0, 240);
      stopBmWorker('exit-' + code);
      finish(reject, new Error('BlueMagpie-TTS worker 結束（code ' + code + '）' + (tail ? '：' + tail : '')));
    });
  });
  bmReady.catch(() => {});
  return bmReady;
}

async function synthesizeBluemagpie(text, voiceObj, opts, outFile) {
  await ensureBmWorker();
  const id = ++bmSeq;
  const baseRate = Number.isFinite(Number(opts.rate)) && Number(opts.rate) > 0 ? Number(opts.rate) : 190;
  const speed = Math.max(0.6, Math.min(1.6, (baseRate / 190) * ageRateMultiplier(opts.ageStage)));
  const timeoutMs = Math.min(180000, Math.max(60000, 30000 + text.length * 250));
  armBmIdle();
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      bmPending.delete(id);
      reject(new Error('BlueMagpie-TTS 合成逾時'));
    }, timeoutMs);
    bmPending.set(id, {
      resolve: (m) => { clearTimeout(timer); armBmIdle(); resolve(m); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
    try {
      bmProc.stdin.write(JSON.stringify({ id, text, voice: voiceObj.file, speed, out: outFile }) + '\n');
    } catch (e) {
      clearTimeout(timer);
      bmPending.delete(id);
      reject(new Error('寫入 BlueMagpie-TTS 佇列失敗：' + e.message));
    }
  });
}

function detectKokoro() {
  const py = process.env.CATMASTER_TTS_PY || path.join(HOME, 'CatMaster-3d', 'tts-venv', 'bin', 'python');
  const modelDir = process.env.CATMASTER_TTS_MODEL || path.join(HOME, 'CatMaster-3d', 'tts-models', 'kokoro-multi-lang-v1_0');
  const worker = externalPath(path.join(__dirname, 'tts_kokoro_worker.py'));
  const ok = fs.existsSync(py) && fs.existsSync(path.join(modelDir, 'model.onnx')) && fs.existsSync(worker);
  return { ok, py, modelDir, worker };
}

// 常駐溫啟動 Kokoro Python worker（首句 ~0.5s 載入，後續每句 ~0.6-0.8s）
let workerProc = null;
let workerReady = null;
let workerBuf = '';
let reqSeq = 0;
const pending = new Map();

function stopWorker() {
  if (workerProc) {
    try { workerProc.kill('SIGTERM'); } catch {}
    workerProc = null;
  }
  workerReady = null;
  for (const [, p] of pending) p.reject(new Error('Kokoro worker 已關閉'));
  pending.clear();
}

function ensureKokoroWorker() {
  const d = detectKokoro();
  if (!d.ok) return Promise.reject(new Error('本機 Kokoro AI 語音模型尚未就緒'));
  if (workerReady && workerProc && workerProc.exitCode === null) return workerReady;

  stopWorker();
  workerBuf = '';
  const child = spawn(d.py, [d.worker, d.modelDir], { stdio: ['pipe', 'pipe', 'pipe'] });
  workerProc = child;

  workerReady = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Kokoro AI 語音啟動逾時')), 20000);
    child.stdout.on('data', (chunk) => {
      workerBuf += chunk.toString('utf8');
      let i;
      while ((i = workerBuf.indexOf('\n')) >= 0) {
        const line = workerBuf.slice(0, i).trim();
        workerBuf = workerBuf.slice(i + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.ready) {
          clearTimeout(timer);
          resolve(msg);
          continue;
        }
        const p = pending.get(msg.id);
        if (p) {
          pending.delete(msg.id);
          if (msg.ok) p.resolve(msg);
          else p.reject(new Error(msg.error || 'Kokoro 合成失敗'));
        }
      }
    });
    child.on('error', (err) => { clearTimeout(timer); stopWorker(); reject(err); });
    child.on('close', () => { clearTimeout(timer); stopWorker(); });
  });
  return workerReady;
}

async function synthesizeKokoro(text, voiceObj, rate, outFile) {
  await ensureKokoroWorker();
  const id = ++reqSeq;
  // 190 字/分對應 speed=1.0
  const speed = Number.isFinite(Number(rate)) && Number(rate) > 0
    ? Math.max(0.72, Math.min(1.38, Number(rate) / 190))
    : 1.0;
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Kokoro 合成逾時'));
    }, 25000);
    pending.set(id, {
      resolve: (m) => { clearTimeout(timer); resolve(m); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
    workerProc.stdin.write(JSON.stringify({ id, text, sid: voiceObj.sid, speed, out: outFile }) + '\n');
  });
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 25000, maxBuffer: 4 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message || '').trim() || cmd + ' 執行失敗'));
      else resolve(stdout);
    });
  });
}

const MAC_PREF_ZH = ['Meijia', 'Tingting', 'Sinji'];
const MAC_PREF_EN = ['Samantha', 'Karen', 'Daniel'];
const LANG_LABEL = { zh_TW: '繁中・台灣', zh_CN: '中文・大陸', zh_HK: '粵語・香港', en_US: '英文・美國', en_GB: '英文・英國', en_AU: '英文・澳洲', ja_JP: '日文' };

let cachedMacVoices = null;
async function listMacVoices() {
  if (cachedMacVoices) return cachedMacVoices;
  try {
    const out = await run('say', ['-v', '?']);
    cachedMacVoices = out.split(/\r?\n/).map((line) => {
      const m = line.match(/^(\S+(?:\s+\S+)*?)\s+([a-z]{2}_[A-Z]{2})\s+#\s*(.*)$/);
      return m ? { name: m[1].trim(), lang: m[2], sample: m[3].trim() } : null;
    }).filter(Boolean);
  } catch { cachedMacVoices = []; }
  return cachedMacVoices;
}

async function listSystemVoicesFiltered() {
  if (process.platform === 'darwin') {
    const all = await listMacVoices();
    const keep = all.filter((v) => /^(zh_TW|zh_CN|zh_HK|en_US|en_GB|en_AU|ja_JP)$/.test(v.lang));
    // CR-0038：新版 macOS 的 `say -v '?'` 名稱帶語系後綴（如「Meijia (中文（台灣）)」），偏好清單改用前綴比對
    const prefIdx = (name, prefs) => prefs.findIndex((p) => name === p || name.startsWith(p + ' ') || name.startsWith(p + ' ('));
    const rank = (v) => {
      const i = prefIdx(v.name, MAC_PREF_ZH); if (i >= 0) return i;
      if (v.lang === 'zh_TW') return 10; if (v.lang === 'zh_CN') return 20; if (v.lang === 'zh_HK') return 30;
      const j = prefIdx(v.name, MAC_PREF_EN); if (j >= 0) return 40 + j;
      if (/^en_/.test(v.lang)) return 50; return 60;
    };
    return keep.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
      .map((v) => ({ name: v.name, lang: v.lang, engine: 'system', label: v.name + '（系統・' + (LANG_LABEL[v.lang] || v.lang) + '）' }));
  }
  return [];
}

async function listVoicesFiltered() {
  const bm = detectBluemagpie();
  const blueMagpieVoices = bm.ok ? listBluemagpieVoices().map(({ file, ...rest }) => rest) : [];
  const kokoroReady = detectKokoro().ok;
  const sysVoices = await listSystemVoicesFiltered();
  return {
    blueMagpieReady: bm.ok,
    blueMagpieDefault: { female: 'bluemagpie:xiaobei', male: 'bluemagpie:yunjian' },
    kokoroReady,
    voices: [...blueMagpieVoices, ...(kokoroReady ? KOKORO_VOICES : []), ...sysVoices],
  };
}

async function pickMacVoice(text) {
  const voices = await listMacVoices();
  const isZh = /[\u3400-\u9fff]/.test(text);
  const prefs = isZh ? MAC_PREF_ZH : MAC_PREF_EN;
  for (const name of prefs) {
    const hit = voices.find((v) => v.name === name || v.name.startsWith(name + ' ') || v.name.startsWith(name + ' ('));
    if (hit) return hit.name;
  }
  // CR-0038：`say -v '?'` 原始順序是大陸腔在前；中文回退固定先挑台灣腔（zh_TW → zh_CN → zh_HK）
  const langs = isZh ? [/^zh_TW/, /^zh_CN/, /^zh_HK/] : [/^en_US/, /^en_GB/, /^en_AU/];
  for (const re of langs) { const langHit = voices.find((v) => re.test(v.lang)); if (langHit) return langHit.name; }
  const anyHit = voices.find((v) => (isZh ? /^zh_/ : /^en_/).test(v.lang));
  return anyHit ? anyHit.name : null;
}

function pickKokoroVoice(text, gender = 'female', ageStage = 'young') {
  const isZh = /[\u3400-\u9fff]/.test(text);
  const isMale = gender === 'male';
  if (isZh) {
    let target = isMale ? 'kokoro:zm_yunxi' : 'kokoro:zf_xiaobei';
    if (ageStage === 'kitten') target = isMale ? 'kokoro:zm_yunxia' : 'kokoro:zf_xiaobei';
    else if (ageStage === 'middle') target = isMale ? 'kokoro:zm_yunjian' : 'kokoro:zf_xiaoxiao';
    else if (ageStage === 'senior') target = isMale ? 'kokoro:zm_yunyang' : 'kokoro:zf_xiaoxiao';
    return KOKORO_VOICES.find((v) => v.name === target) || KOKORO_VOICES.find((v) => v.name === (isMale ? 'kokoro:zm_yunxi' : 'kokoro:zf_xiaobei'));
  }
  return KOKORO_VOICES.find((v) => v.name === (isMale ? 'kokoro:am_michael' : 'kokoro:af_heart'));
}
function ageRateMultiplier(ageStage = 'young') {
  if (ageStage === 'kitten') return 1.08;
  if (ageStage === 'middle') return 0.96;
  if (ageStage === 'senior') return 0.88;
  return 1.0;
}

async function synthesize(rawText, opts = {}) {
  const text = String(rawText || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 260);
  if (!text) return { ok: false, error: '沒有要朗讀的文字' };
  const file = path.join(os.tmpdir(), 'catmaster-tts-' + crypto.randomBytes(6).toString('hex') + '.wav');
  const t0 = Date.now();
  const reqVoice = typeof opts.voice === 'string' && opts.voice ? opts.voice : 'auto';
  try {
    // 1) BlueMagpie-TTS（CR-0038 預設）：'auto' 依貓咪性別挑女聲／男聲；明確指定時用該聲線
    const bmInfo = detectBluemagpie();
    if (bmInfo.ok) {
      let bmVoice = null;
      if (reqVoice === 'auto') bmVoice = pickBluemagpieVoice(opts.gender, opts.ageStage);
      else if (reqVoice.startsWith(BM_VOICE_PREFIX)) bmVoice = listBluemagpieVoices().find((v) => v.name === reqVoice) || null;
      if (bmVoice) {
        try {
          const res = await synthesizeBluemagpie(text, bmVoice, opts, file);
          const wav = fs.readFileSync(file);
          return { ok: true, wav, voice: bmVoice.name, voiceLabel: bmVoice.label, engine: 'bluemagpie', gender: bmVoice.gender, ms: Date.now() - t0, genMs: res.ms, dur: res.dur, rms: res.rms, tries: res.tries };
        } catch (bmErr) {
          console.warn('[tts] BlueMagpie-TTS 失敗，改用備援語音：', bmErr.message);
        }
      }
    }

    // 2) Kokoro-82M 備援
    const kokoroInfo = detectKokoro();
    const wantKokoro = reqVoice.startsWith('kokoro:')
      ? KOKORO_VOICES.find((v) => v.name === reqVoice)
      : (reqVoice === 'auto' && kokoroInfo.ok ? pickKokoroVoice(text, opts.gender, opts.ageStage) : null);

    if (wantKokoro && kokoroInfo.ok) {
      try {
        const baseRate = Number.isFinite(Number(opts.rate)) && Number(opts.rate) > 0 ? Number(opts.rate) : 190;
        const effRate = baseRate * ageRateMultiplier(opts.ageStage);
        const res = await synthesizeKokoro(text, wantKokoro, effRate, file);
        const wav = fs.readFileSync(file);
        return { ok: true, wav, voice: wantKokoro.name, voiceLabel: wantKokoro.label, engine: 'kokoro', ms: Date.now() - t0, genMs: res.ms };
      } catch (kErr) {
        console.warn('[tts] Kokoro 失敗，自動回退系統語音：', kErr.message);
      }
    }

    // 3) 系統語音回退
    let voice = null;
    if (process.platform === 'darwin') {
      const want = reqVoice !== 'auto' && !reqVoice.startsWith('kokoro:') && !reqVoice.startsWith(BM_VOICE_PREFIX)
        ? (await listMacVoices()).find((v) => v.name === reqVoice)
        : null;
      voice = want ? want.name : await pickMacVoice(text);
      const rate = Number.isFinite(Number(opts.rate)) && Number(opts.rate) > 0
        ? Math.min(260, Math.max(120, Math.round(Number(opts.rate))))
        : null;
      await run('say', [...(voice ? ['-v', voice] : []), ...(rate ? ['-r', String(rate)] : []), '-o', file, '--file-format=WAVE', '--data-format=LEI16@22050', text]);
    } else if (process.platform === 'win32') {
      const ps = "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; " +
        "$v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like $env:CM_LANG } | Select-Object -First 1; if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }; " +
        "$s.SetOutputToWaveFile($env:CM_OUT); $s.Speak($env:CM_TEXT); $n = $s.Voice.Name; $s.Dispose(); [Console]::Out.Write($n)";
      voice = (await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, CM_OUT: file, CM_TEXT: text, CM_LANG: /[\u3400-\u9fff]/.test(text) ? 'zh-*' : 'en-*' } })).trim() || null;
    } else {
      await run('espeak-ng', ['-w', file, text]); voice = 'espeak-ng';
    }
    const wav = fs.readFileSync(file);
    return { ok: true, wav, voice, voiceLabel: (voice || '系統語音') + '（系統內建）', engine: 'system', ms: Date.now() - t0 };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally { fs.rm(file, { force: true }, () => {}); }
}

// CR-0038：背景預熱 BlueMagpie-TTS（啟動後在背景載入模型，第一句就不必等 20 秒）；閒置 15 分鐘自動釋放記憶體
function prewarmBluemagpie() {
  if (!detectBluemagpie().ok) return false;
  ensureBmWorker().catch((e) => { console.warn('[tts] BlueMagpie-TTS 預熱失敗：', e.message); });
  return true;
}

function registerTts(ipcMain) {
  app.on('before-quit', () => { stopBmWorker('quit'); stopWorker(); });
  ipcMain.handle('catmaster:tts', (_e, { text, voice, rate, gender, ageStage } = {}) => synthesize(text, { voice, rate, gender, ageStage }));
  ipcMain.handle('tts:listVoices', async () => {
    try {
      const { blueMagpieReady, blueMagpieDefault, kokoroReady, voices } = await listVoicesFiltered();
      return { ok: true, blueMagpieReady, blueMagpieDefault, kokoroReady, voices, engine: blueMagpieReady ? 'bluemagpie' : (kokoroReady ? 'kokoro' : 'system'), platform: process.platform };
    } catch (e) {
      return { ok: false, error: e.message, blueMagpieReady: false, kokoroReady: false, voices: [] };
    }
  });
}

module.exports = { registerTts, synthesize, listVoicesFiltered, detectKokoro, detectBluemagpie, listBluemagpieVoices, prewarmBluemagpie, stopBmWorker };
