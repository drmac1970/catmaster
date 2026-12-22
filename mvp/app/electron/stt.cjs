// CatMaster CR-0031（v1.8.0）：100% 本機離線語音輸入（whisper.cpp，MIT）
// - 渲染程序以 Web Audio 錄音、轉成 16 kHz 單聲道 16-bit WAV 後送進來；本模組只負責在暫存目錄寫 WAV、
//   呼叫本機 whisper-cli（Metal/CoreML 加速）轉寫、解析 JSON 結果並清掉暫存檔。音訊永不離開這台電腦。
// - 二進位與模型可透過環境變數 CATMASTER_STT_BIN／CATMASTER_STT_MODEL 覆寫（QA 亦用此注入假 binary 驗證流程）。
// - 無 Electron 依賴的核心函式（detectStt/buildWav/transcribe）可直接用 Node 呼叫測試。
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let app = null;
try { const e = require('electron'); if (e && typeof e.getPath === 'function') app = e; } catch {}

const HOME = os.homedir();
const ZH_PROMPT = '以下是主人對桌面貓咪說的話，請用繁體中文（臺灣）逐字轉寫。';
const MODEL_NAMES = [
  'ggml-large-v3-turbo-q5_0.bin', 'ggml-large-v3-turbo-q8_0.bin', 'ggml-large-v3-turbo.bin',
  'ggml-small-q5_1.bin', 'ggml-small.bin', 'ggml-base-q5_1.bin', 'ggml-base.bin', 'ggml-tiny.bin',
];
const BIN_NAMES = ['/opt/homebrew/bin/whisper-cli', '/usr/local/bin/whisper-cli', path.join(HOME, 'CatMaster-3d', 'stt-models', 'whisper-cli')];

function sttDirs() {
  const dirs = [];
  if (process.env.CATMASTER_STT_DIR) dirs.push(process.env.CATMASTER_STT_DIR);
  dirs.push(path.join(HOME, 'CatMaster-3d', 'stt-models'));
  if (app) { try { dirs.push(path.join(app.getPath('userData'), 'stt-models')); } catch {} }
  dirs.push(path.join(__dirname, '..', 'stt-models'));
  return dirs;
}

function findBin() {
  if (process.env.CATMASTER_STT_BIN) return fs.existsSync(process.env.CATMASTER_STT_BIN) ? process.env.CATMASTER_STT_BIN : null;
  for (const b of BIN_NAMES) if (fs.existsSync(b)) return b;
  try { const w = execFileSync('which', ['whisper-cli'], { encoding: 'utf8', timeout: 1500 }).trim(); if (w && fs.existsSync(w)) return w; } catch {}
  return null;
}

function findModel() {
  const list = [];
  if (process.env.CATMASTER_STT_MODEL) list.push(process.env.CATMASTER_STT_MODEL);
  for (const d of sttDirs()) for (const n of MODEL_NAMES) list.push(path.join(d, n));
  for (const m of list) { try { if (fs.existsSync(m) && fs.statSync(m).size > 1024 * 1024) return m; } catch {} }
  return null;
}

function detectStt() {
  const bin = findBin();
  const model = findModel();
  const res = { ok: !!(bin && model), bin: bin || null, model: model || null, modelName: model ? path.basename(model) : null, threads: Math.max(2, Math.min(8, os.cpus().length - 1)), modelsDir: path.join(HOME, 'CatMaster-3d', 'stt-models') };
  if (!bin) res.error = '找不到 whisper-cli（本機語音轉寫引擎）。請在終端機執行 brew install whisper-cpp';
  else if (!model) res.error = '尚未下載語音模型（' + res.modelsDir + '）。請執行 catmaster 的模型下載腳本，或將 ggml-large-v3-turbo-q5_0.bin 放入該資料夾。';
  return res;
}

/** 把 16-bit 小端 PCM 包成 WAV（PCM 格式 1） */
function buildWav(pcm, sampleRate = 16000, channels = 1, bitsPerSample = 16) {
  const data = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm || []);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
  h.writeUInt16LE(channels * (bitsPerSample / 8), 32); h.writeUInt16LE(bitsPerSample, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** 解析 whisper.cpp 的 JSON（或退回 .txt）輸出 */
function parseWhisperOutput(jsonText, txtText) {
  if (jsonText) {
    try {
      const j = JSON.parse(jsonText);
      const arr = Array.isArray(j.transcription) ? j.transcription : [];
      const segs = arr.map((s) => ({ text: String(s?.text || '').trim(), from: s?.offsets?.from ?? null, to: s?.offsets?.to ?? null })).filter((s) => s.text);
      const text = segs.map((s) => s.text).join('').replace(/\s+/g, ' ').trim();
      if (text) return { text, segments: segs, language: j.result?.language || null };
    } catch {}
  }
  if (txtText) {
    const text = String(txtText).replace(/\[[\d:.\s\->]+\]/g, '').replace(/\s+/g, ' ').trim();
    if (text) return { text, segments: [{ text }], language: null };
  }
  return { text: '', segments: [], language: null };
}

let current = null; // { child, cancelled }

/**
 * 轉寫一段 WAV（16kHz 單聲道 16-bit 最準；其他格式 whisper-cli 會自行處理）
 * @returns {Promise<{ok:boolean, text?:string, ms?:number, lang?:string, segments?:Array, code?:string, error?:string}>}
 */
function transcribe(wavBuf, opts = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const d = detectStt();
    if (!d.ok) return resolve({ ok: false, code: 'notinstalled', error: d.error });
    if (current) return resolve({ ok: false, code: 'busy', error: '上一段語音還在轉寫中，請稍候' });
    let wav;
    try { wav = Buffer.isBuffer(wavBuf) ? wavBuf : Buffer.from(wavBuf instanceof ArrayBuffer ? new Uint8Array(wavBuf) : wavBuf || []); } catch { wav = Buffer.alloc(0); }
    if (wav.length < 44 + 3200 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
      return resolve({ ok: false, code: 'audio', error: '音訊格式不正確，請再錄一次' });
    }
    const language = String(opts.language || 'zh').slice(0, 8);
    const prompt = typeof opts.prompt === 'string' ? opts.prompt : (language === 'zh' ? ZH_PROMPT : '');
    const timeoutMs = Math.max(3000, Math.min(120000, Number(opts.timeoutMs) || 45000));
    let dir;
    try { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catmaster-stt-')); } catch (e) { return resolve({ ok: false, code: 'temp', error: '無法建立暫存資料夾：' + e.message }); }
    const inPath = path.join(dir, 'speech.wav'), outPrefix = path.join(dir, 'out');
    try { fs.writeFileSync(inPath, wav, { mode: 0o600 }); } catch (e) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} return resolve({ ok: false, code: 'temp', error: '無法寫入暫存音訊：' + e.message }); }
    const args = ['-m', d.model, '-f', inPath, '-l', language, '-t', String(d.threads), '-oj', '-otxt', '-of', outPrefix, '-np', '-nt'];
    if (prompt) args.push('--prompt', prompt);
    let child;
    try { child = spawn(d.bin, args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} return resolve({ ok: false, code: 'spawn', error: '無法啟動語音轉寫引擎：' + e.message }); }
    const job = { child, cancelled: false, timedOut: false };
    current = job;
    let stderr = '';
    child.stdout.on('data', () => {});
    child.stderr.on('data', (c) => { if (stderr.length < 4000) stderr += c.toString('utf8'); });
    const timer = setTimeout(() => { job.timedOut = true; try { child.kill('SIGKILL'); } catch {} }, timeoutMs);
    const finish = (res) => {
      clearTimeout(timer);
      if (current === job) current = null;
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
      resolve({ ...res, ms: Date.now() - t0 });
    };
    child.on('error', (e) => finish({ ok: false, code: 'spawn', error: '無法啟動語音轉寫引擎：' + e.message }));
    child.on('close', (code) => {
      if (job.cancelled) return finish({ ok: false, code: 'cancelled', error: '已取消錄音轉寫' });
      if (job.timedOut) return finish({ ok: false, code: 'timeout', error: '語音轉寫逾時（' + Math.round(timeoutMs / 1000) + ' 秒），請縮短句子再試' });
      let jsonText = '', txtText = '';
      try { jsonText = fs.readFileSync(outPrefix + '.json', 'utf8'); } catch {}
      try { txtText = fs.readFileSync(outPrefix + '.txt', 'utf8'); } catch {}
      const parsed = parseWhisperOutput(jsonText, txtText);
      if (code !== 0 && !parsed.text) {
        const detail = stderr.split('\n').filter((l) => /error|failed|no such|cannot|invalid/i.test(l)).slice(-2).join(' ').slice(0, 200);
        return finish({ ok: false, code: 'engine', error: '語音轉寫引擎失敗（exit ' + code + '）' + (detail ? '：' + detail : '') });
      }
      if (!parsed.text) return finish({ ok: false, code: 'empty', error: '沒有聽到清楚的語音，靠近麥克風再說一次好嗎？' });
      finish({ ok: true, text: parsed.text.slice(0, 1000), segments: parsed.segments.slice(0, 40), lang: parsed.language || language, engine: 'whisper.cpp', model: d.modelName });
    });
  });
}

function cancelStt() {
  if (!current) return { ok: false };
  current.cancelled = true;
  try { current.child.kill('SIGTERM'); setTimeout(() => { try { current?.child?.kill('SIGKILL'); } catch {} }, 800).unref?.(); } catch {}
  return { ok: true };
}

function registerStt(ipcMain) {
  ipcMain.handle('stt:status', () => { const d = detectStt(); return { ok: d.ok, available: d.ok, bin: d.bin, modelName: d.modelName, threads: d.threads, modelsDir: d.modelsDir, error: d.error || null, engine: 'whisper.cpp' }; });
  ipcMain.handle('stt:transcribe', async (_e, req = {}) => {
    const wav = req?.wav;
    return transcribe(wav, { language: req?.language || 'zh', prompt: req?.prompt, timeoutMs: req?.timeoutMs });
  });
  ipcMain.handle('stt:cancel', () => cancelStt());
}

module.exports = { registerStt, detectStt, buildWav, parseWhisperOutput, transcribe, cancelStt, ZH_PROMPT };
