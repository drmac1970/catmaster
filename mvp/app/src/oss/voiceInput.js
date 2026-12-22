// CatMaster CR-0031（v1.8.0）：本機語音輸入前端控制器
// - Web Audio 直接擷取 Float32 PCM（不依賴雲端 Web Speech API），線性重取樣成 16 kHz 單聲道 16-bit WAV。
// - 音量端點偵測（VAD）：開始說話後停頓約 1.1 秒自動結束；最長 20 秒；全程沒聲音 6 秒自動取消，避免誤送。
// - 純函式（encodeWav16k/rms/mergeChunks）與控制器分離，便於無頭 QA 直接測試。

/** 把任意取樣率的單聲道 Float32 線性重取樣成 16 kHz */
export function resampleTo16k(input, sampleRate = 48000) {
  const src = input instanceof Float32Array ? input : new Float32Array(input || 0);
  const sr = Math.max(8000, Number(sampleRate) || 48000);
  if (sr === 16000) return src.slice();
  const ratio = sr / 16000;
  const outLen = Math.max(1, Math.floor(src.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const p = i * ratio, i0 = Math.floor(p), i1 = Math.min(src.length - 1, i0 + 1), f = p - i0;
    out[i] = src[i0] * (1 - f) + src[i1] * f;
  }
  return out;
}

/** Float32 [-1,1] → 16-bit 小端 PCM */
export function floatTo16BitPCM(input) {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i] || 0));
    out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  }
  return out;
}

/** Float32（任意取樣率）→ 16 kHz 單聲道 16-bit WAV ArrayBuffer */
export function encodeWav16k(input, sampleRate = 48000) {
  const pcm = floatTo16BitPCM(resampleTo16k(input, sampleRate));
  const dataLen = pcm.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + dataLen, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, dataLen, true);
  new Int16Array(buf, 44).set(pcm);
  return buf;
}

export function rmsOf(input) {
  let s = 0; const n = input.length || 1;
  for (let i = 0; i < input.length; i++) s += input[i] * input[i];
  return Math.sqrt(s / n);
}

export function mergeChunks(chunks) {
  let len = 0; for (const c of chunks) len += c.length;
  const out = new Float32Array(len); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** 由 WAV ArrayBuffer 解析 16k 單聲道樣本（QA 用：驗證編碼後可還原） */
export function decodeWav16k(ab) {
  const v = new DataView(ab);
  const rate = v.getUint32(24, true), bits = v.getUint16(34, true), ch = v.getUint16(22, true);
  let off = 12; while (off + 8 <= ab.byteLength) { const id = String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3)); const sz = v.getUint32(off + 4, true); if (id === 'data') { const pcm = new Int16Array(ab, off + 8, Math.floor(sz / 2)); return { rate, bits, channels: ch, pcm }; } off += 8 + sz + (sz & 1); }
  throw new Error('WAV data chunk not found');
}

const DEFAULTS = {
  silenceMs: 1100,        // 說完後停頓多久自動送出
  speechThreshold: 0.016, // 視為「有在說話」的音量門檻
  silenceThreshold: 0.008,
  minSpeechMs: 280,
  maxMs: 20000,
  noSpeechMs: 6000,
  language: 'zh',
};

/**
 * @param {{ api: {status:Function, transcribe:Function, cancel:Function}, onChange?:Function, onLevel?:Function, onResult?:Function, onError?:Function, opts?:object }} deps
 */
export function createVoiceInput(deps = {}) {
  const api = deps.api;
  const cfg = { ...DEFAULTS, ...(deps.opts || {}) };
  let state = 'idle'; // idle | recording | transcribing
  let stream = null, ctx = null, source = null, proc = null, sink = null;
  let chunks = [], sampleRate = 48000, t0 = 0, speechMs = 0, lastVoiceAt = 0, timer = null, speechEver = false, totalMs = 0;
  const log = { sessions: [], errors: [], lastText: '' };

  const setState = (s, extra) => { state = s; try { deps.onChange && deps.onChange(s, extra || null); } catch {} };
  const fail = (code, message) => { log.errors.push({ code, message, t: Date.now() }); try { deps.onError && deps.onError({ code, message }); } catch {} };

  function teardown() {
    if (timer) { clearInterval(timer); timer = null; }
    try { proc && (proc.onaudioprocess = null); proc && proc.disconnect(); } catch {}
    try { source && source.disconnect(); } catch {}
    try { sink && sink.disconnect(); } catch {}
    try { stream && stream.getTracks().forEach((t) => t.stop()); } catch {}
    try { ctx && ctx.state !== 'closed' && ctx.close(); } catch {}
    stream = ctx = source = proc = sink = null; chunks = [];
  }

  async function start() {
    if (state !== 'idle') return { ok: false, code: 'busy' };
    if (!api || typeof api.transcribe !== 'function') { fail('unavailable', '語音輸入只在桌面版可用（瀏覽器預覽沒有麥克風轉寫服務）。'); return { ok: false, code: 'unavailable' }; }
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
    if (!md || typeof md.getUserMedia !== 'function') { fail('nomedia', '這台電腦或測試環境沒有可用的麥克風。請確認系統已接上麥克風並允許 CatMaster 使用。'); return { ok: false, code: 'nomedia' }; }
    try {
      stream = await md.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      const name = e?.name || '';
      const msg = name === 'NotAllowedError' || name === 'SecurityError'
        ? '麥克風權限被拒絕了。請到「系統設定 → 隱私權與安全性 → 麥克風」打開 CatMaster，再試一次。'
        : (name === 'NotFoundError' ? '找不到麥克風。接上麥克風或檢查輸入裝置後再試一次。' : '無法開啟麥克風：' + (e?.message || name));
      fail('mic', msg); return { ok: false, code: 'mic', error: msg };
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    try {
      ctx = new AC();
      if (ctx.state === 'suspended') await ctx.resume();
      sampleRate = ctx.sampleRate || 48000;
      source = ctx.createMediaStreamSource(stream);
      proc = ctx.createScriptProcessor(4096, 1, 1);
      sink = ctx.createGain(); sink.gain.value = 0;
      chunks = []; speechMs = 0; speechEver = false; totalMs = 0; t0 = performance.now(); lastVoiceAt = t0;
      proc.onaudioprocess = (ev) => {
        if (state !== 'recording') return;
        const inp = ev.inputBuffer.getChannelData(0);
        const copy = new Float32Array(inp.length); copy.set(inp); chunks.push(copy);
        const now = performance.now(); const dt = copy.length / sampleRate * 1000; totalMs += dt;
        const rms = rmsOf(copy);
        try { deps.onLevel && deps.onLevel(Math.min(1, rms * 9), rms); } catch {}
        if (rms >= cfg.speechThreshold) { speechEver = true; speechMs += dt; lastVoiceAt = now; }
        else if (rms >= cfg.silenceThreshold && speechEver) { speechMs += dt * 0.5; lastVoiceAt = now; }
        if (!speechEver && totalMs >= cfg.noSpeechMs) { stop(false, 'nospeech'); }
        else if (speechEver && speechMs >= cfg.minSpeechMs && now - lastVoiceAt >= cfg.silenceMs) stop(true);
        else if (totalMs >= cfg.maxMs) stop(true);
      };
      source.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
      setState('recording', { sampleRate });
      return { ok: true };
    } catch (e) {
      teardown(); fail('audio', '無法啟動錄音：' + (e?.message || String(e))); return { ok: false, code: 'audio', error: String(e?.message || e) };
    }
  }

  async function stop(auto = true, reason = 'user') {
    if (state !== 'recording') return { ok: false, code: 'notrecording' };
    const durMs = Math.round(performance.now() - t0);
    const sr = sampleRate; const all = mergeChunks(chunks);
    teardown();
    if (reason === 'nospeech' || !speechEver || speechMs < cfg.minSpeechMs) {
      setState('idle');
      const msg = reason === 'nospeech' || !speechEver ? '沒有聽到聲音，靠近麥克風再說一次好嗎？' : '說得太短了，按住熱鍵多說一點再放開。';
      fail('nospeech', msg); return { ok: false, code: 'nospeech' };
    }
    setState('transcribing', { durMs });
    const wav = encodeWav16k(all, sr);
    const tStart = performance.now();
    const session = { durMs, wavBytes: wav.byteLength, sampleRate: sr, auto, reason };
    let r;
    try { r = await api.transcribe(new Uint8Array(wav), { language: cfg.language }); } catch (e) { r = { ok: false, code: 'ipc', error: String(e?.message || e) }; }
    if (r?.ok && r.text) {
      log.lastText = r.text; log.sessions.push({ ...session, ms: Math.round(performance.now() - tStart), engineMs: r.ms, text: r.text, engine: r.engine || 'whisper.cpp' });
      setState('idle');
      try { deps.onResult && deps.onResult({ text: r.text, ms: r.ms, engineMs: Math.round(performance.now() - tStart), session }); } catch {}
      return { ok: true, text: r.text };
    }
    setState('idle');
    if (r?.code === 'cancelled') return { ok: false, code: 'cancelled' };
    fail(r?.code || 'stt', r?.error || '語音轉寫失敗，請再試一次。');
    return { ok: false, error: r?.error };
  }

  function cancel() {
    if (state === 'recording') { teardown(); setState('idle'); return { ok: true }; }
    if (state === 'transcribing') { try { api?.cancel && api.cancel(); } catch {} return { ok: true }; }
    return { ok: false };
  }

  async function toggle() {
    if (state === 'idle') return start();
    if (state === 'recording') return stop(false, 'user');
    return { ok: false, code: 'busy' };
  }

  return { get state() { return state; }, get log() { return log; }, start, stop, cancel, toggle, config: cfg, _debug: () => ({ speechMs: Math.round(speechMs), totalMs: Math.round(totalMs), speechEver }) };
}
