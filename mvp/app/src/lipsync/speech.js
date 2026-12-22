// CR-0022：整合成熟開源 mrxz/wLipSync（MIT）WASM 音訊對嘴引擎
// 取代舊自寫 lipsync/engine.js 與 lipsync/mfcc.js。
// - playSpeech(arrayBuffer)：真實音訊經 AudioContext + createWLipSyncNode 即時輸出 A/I/U/E/O 權重驅動 VRM 原生母音表情。
// - startTextFallback(text)：靜音或瀏覽器 speechSynthesis 無音訊緩衝時的柔和音節回退。
import { createWLipSyncNode } from 'wlipsync';

export const VOWEL_TO_VRM = { A: 'aa', E: 'ee', I: 'ih', O: 'oh', U: 'ou' };
const VRM_VOWELS = ['aa', 'ih', 'ou', 'ee', 'oh'];

let cachedProfile = null;
async function getProfile() {
  if (!cachedProfile) {
    const resp = await fetch('./assets/wlipsync-profile.json');
    if (!resp.ok) throw new Error('無法載入 wlipsync-profile.json');
    cachedProfile = await resp.json();
  }
  return cachedProfile;
}

export class SpeechPlayer {
  constructor() {
    this.ctx = null;
    this.node = null;
    this.src = null;
    this.mode = 'none'; // 'none' | 'wlipsync' | 'fallback'
    this.info = null;
    this.weights = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    this.peaks = { A: 0, E: 0, I: 0, O: 0, U: 0, volume: 0 };
    this._fallbackEnd = 0;
    this._fallbackT = 0;
    this._fallbackVowel = 'aa';
    this._fallbackNext = 0;
  }

  async _ensureAudio() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (!this.node) {
      const profile = await getProfile();
      this.node = await createWLipSyncNode(this.ctx, profile);
    }
    return this.ctx;
  }

  stop() {
    try { this.src?.stop(); } catch {}
    try { this.src?.disconnect(); } catch {}
    this.src = null;
    this.mode = 'none';
    this._fallbackEnd = 0;
    for (const k of VRM_VOWELS) this.weights[k] = 0;
  }

  async playSpeech(arrayBuffer, { voice = null, silent = false, onstart, onend } = {}) {
    const ctx = await this._ensureAudio();
    this.stop();
    const t0 = performance.now();
    const audioBuf = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const decodeMs = performance.now() - t0;

    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(this.node);

    // 同時輸出到喇叭（silent=true 時靜音拉取 AudioWorklet，方便無頭測試）
    if (silent) {
      const g = ctx.createGain();
      g.gain.value = 0;
      this.node.connect(g);
      g.connect(ctx.destination);
    } else {
      src.connect(ctx.destination);
      // 確保 AudioWorklet 也被拉取（零增益旁路）
      const g = ctx.createGain();
      g.gain.value = 0;
      this.node.connect(g);
      g.connect(ctx.destination);
    }

    this.peaks = { A: 0, E: 0, I: 0, O: 0, U: 0, volume: 0 };
    this.info = {
      engine: 'wLipSync (MIT WASM)',
      voice,
      durationSec: +audioBuf.duration.toFixed(2),
      decodeMs: +decodeMs.toFixed(1),
    };
    this.src = src;
    this.mode = 'wlipsync';

    src.onended = () => {
      if (this.src === src) {
        this.src = null;
        this.mode = 'none';
        for (const k of VRM_VOWELS) this.weights[k] = 0;
      }
      onend?.();
    };

    src.start();
    onstart?.(this.info);
    return this.info;
  }

  startTextFallback(text, durationMs = 0) {
    this.stop();
    const ms = durationMs > 0 ? durationMs : Math.max(800, 350 + String(text || '').length * 145);
    this._fallbackEnd = performance.now() + ms;
    this._fallbackT = 0;
    this._fallbackNext = 0;
    this.mode = 'fallback';
  }

  get speaking() {
    return this.mode === 'wlipsync' || this.mode === 'fallback';
  }

  getWeights(dtSec = 1 / 60) {
    if (this.mode === 'wlipsync' && this.node) {
      const w = this.node.weights || {};
      const vol = this.node.volume || 0;
      if (vol > this.peaks.volume) this.peaks.volume = vol;
      const gate = vol > 0.012 ? 1 : 0;
      for (const [vowel, expr] of Object.entries(VOWEL_TO_VRM)) {
        const raw = w[vowel] || 0;
        if (raw > this.peaks[vowel]) this.peaks[vowel] = raw;
        const target = Math.min(1, raw * 1.15 * gate);
        this.weights[expr] += (target - this.weights[expr]) * Math.min(1, dtSec * 24);
      }
      return this.weights;
    }
    if (this.mode === 'fallback') {
      if (performance.now() >= this._fallbackEnd) {
        this.stop();
        return this.weights;
      }
      this._fallbackT += dtSec;
      this._fallbackNext -= dtSec;
      if (this._fallbackNext <= 0) {
        this._fallbackVowel = VRM_VOWELS[Math.floor(Math.random() * VRM_VOWELS.length)];
        this._fallbackNext = 0.11 + Math.random() * 0.08;
      }
      const env = 0.35 + 0.55 * Math.abs(Math.sin(this._fallbackT * 11));
      for (const v of VRM_VOWELS) {
        const target = v === this._fallbackVowel ? env : 0;
        this.weights[v] += (target - this.weights[v]) * Math.min(1, dtSec * 18);
      }
      return this.weights;
    }
    for (const v of VRM_VOWELS) {
      this.weights[v] += (0 - this.weights[v]) * Math.min(1, dtSec * 20);
    }
    return this.weights;
  }

  dominantViseme() {
    let best = 'neutral', bestV = 0.12;
    for (const v of VRM_VOWELS) {
      if (this.weights[v] > bestV) { bestV = this.weights[v]; best = v; }
    }
    return best;
  }
}
