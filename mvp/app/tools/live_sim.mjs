// CatMaster CR-0012：模擬串流（即時）對嘴：每 16.7 ms（60 fps）拿最近 4096 個樣本呼叫 LiveLipSync.update，
// 量每次呼叫耗時，並與整段分析結果比對（找最佳時間位移 → 估計即時模式延遲、計算一致率）。
// 用法：node live_sim.mjs <profile.json> <in.wav>
import fs from 'node:fs';
import { readWav } from './wav.mjs';
import { analyzePcm, loadProfile, LiveLipSync, visemeAt } from '../src/lipsync/engine.js';
const [profPath, wavPath] = process.argv.slice(2);
const prof = loadProfile(JSON.parse(fs.readFileSync(profPath, 'utf8')));
const { sampleRate, pcm } = readWav(wavPath);
const off = analyzePcm(pcm, sampleRate, prof);
const live = new LiveLipSync(prof), dt = 1000 / 60, win = 4096, seq = [], times = [];
for (let tMs = 0; tMs < (pcm.length / sampleRate) * 1000 + 300; tMs += dt) {
  const end = Math.min(pcm.length, Math.round((tMs / 1000) * sampleRate)), buf = new Float32Array(win);
  const seg = pcm.subarray(Math.max(0, end - win), end); buf.set(seg, win - seg.length);
  const a = performance.now(); const r = live.update(buf, sampleRate, dt); times.push(performance.now() - a);
  seq.push({ t: tMs / 1000, v: r.viseme });
}
let best = null;
for (let shiftMs = 0; shiftMs <= 200; shiftMs += 10) {
  let same = 0, openSame = 0, n = 0;
  for (const s of seq) { const ref = visemeAt(off.events, s.t - shiftMs / 1000); n++; if (ref === s.v) same++; if ((ref === 'neutral') === (s.v === 'neutral')) openSame++; }
  const r = { shiftMs, agree: same / n, openCloseAgree: openSame / n };
  if (!best || r.agree > best.agree) best = r;
}
times.sort((a, b) => a - b);
console.log(JSON.stringify({ frames: seq.length, perUpdateMsMedian: +times[times.length >> 1].toFixed(3), perUpdateMsP95: +times[Math.floor(times.length * 0.95)].toFixed(3), bestShiftMs: best.shiftMs, agreeAtBestShift: +best.agree.toFixed(3), openCloseAgree: +best.openCloseAgree.toFixed(3) }));
