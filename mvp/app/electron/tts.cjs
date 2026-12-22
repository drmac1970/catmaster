// CatMaster CR-0024：本機自然 AI 神經語音（Sherpa-ONNX Kokoro-82M，Apache-2.0）＋ macOS 系統語音自動回退
// 預設優先使用本機 Kokoro-82M 神經語音（中英自然發音、依貓咪性別自動挑女聲／男聲），產出 WAV 直接驅動 wLipSync WASM 對嘴。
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

const HOME = os.homedir();
function detectKokoro() {
  const py = process.env.CATMASTER_TTS_PY || path.join(HOME, 'CatMaster-3d', 'tts-venv', 'bin', 'python');
  const modelDir = process.env.CATMASTER_TTS_MODEL || path.join(HOME, 'CatMaster-3d', 'tts-models', 'kokoro-multi-lang-v1_0');
  const worker = path.join(__dirname, 'tts_kokoro_worker.py');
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
    const rank = (v) => {
      const i = MAC_PREF_ZH.indexOf(v.name); if (i >= 0) return i;
      if (v.lang === 'zh_TW') return 10; if (v.lang === 'zh_CN') return 20; if (v.lang === 'zh_HK') return 30;
      const j = MAC_PREF_EN.indexOf(v.name); if (j >= 0) return 40 + j;
      if (/^en_/.test(v.lang)) return 50; return 60;
    };
    return keep.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
      .map((v) => ({ name: v.name, lang: v.lang, engine: 'system', label: v.name + '（系統・' + (LANG_LABEL[v.lang] || v.lang) + '）' }));
  }
  return [];
}

async function listVoicesFiltered() {
  const kokoroReady = detectKokoro().ok;
  const sysVoices = await listSystemVoicesFiltered();
  return {
    kokoroReady,
    voices: kokoroReady ? [...KOKORO_VOICES, ...sysVoices] : sysVoices,
  };
}

async function pickMacVoice(text) {
  const voices = await listMacVoices();
  const isZh = /[\u3400-\u9fff]/.test(text);
  const prefs = isZh ? MAC_PREF_ZH : MAC_PREF_EN;
  for (const name of prefs) { const hit = voices.find((v) => v.name === name); if (hit) return hit.name; }
  const langHit = voices.find((v) => (isZh ? /^zh_/ : /^en_/).test(v.lang));
  return langHit ? langHit.name : null;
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
  try {
    const kokoroInfo = detectKokoro();
    const reqVoice = typeof opts.voice === 'string' ? opts.voice : 'auto';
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

    // 系統語音回退
    let voice = null;
    if (process.platform === 'darwin') {
      const want = reqVoice !== 'auto' && !reqVoice.startsWith('kokoro:')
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

function registerTts(ipcMain) {
  app.on('before-quit', stopWorker);
  ipcMain.handle('catmaster:tts', (_e, { text, voice, rate, gender, ageStage } = {}) => synthesize(text, { voice, rate, gender, ageStage }));
  ipcMain.handle('tts:listVoices', async () => {
    try {
      const { kokoroReady, voices } = await listVoicesFiltered();
      return { ok: true, kokoroReady, voices, platform: process.platform };
    } catch (e) {
      return { ok: false, error: e.message, kokoroReady: false, voices: [] };
    }
  });
}

module.exports = { registerTts, synthesize, listVoicesFiltered, detectKokoro };
