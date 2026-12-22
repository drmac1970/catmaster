// CatMaster CR-0012：整段分析一個 WAV，輸出嘴型事件與逐幀資料（含計時），供驗證圖與 RTF 量測
// 用法：node analyze.mjs <profile.json> <in.wav> <out.json> [重複次數]
import fs from 'node:fs';
import { readWav } from './wav.mjs';
import { analyzePcm, loadProfile } from '../src/lipsync/engine.js';
const [profPath, wavPath, outPath, repArg] = process.argv.slice(2);
const tLoad0 = performance.now();
const prof = loadProfile(JSON.parse(fs.readFileSync(profPath, 'utf8')));
const { sampleRate, pcm } = readWav(wavPath);
const loadMs = performance.now() - tLoad0;
const reps = +(repArg || 5); let res, times = [];
for (let i = 0; i < reps; i++) { res = analyzePcm(pcm, sampleRate, prof); times.push(res.computeMs); }
const sorted = [...times].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
const out = { wav: wavPath, profile: prof.name, sampleRate, durationSec: res.durationSec, loadMs, computeMsRuns: times.map((t) => +t.toFixed(2)), computeMsMedian: +med.toFixed(2), rtfMedian: +(med / 1000 / res.durationSec).toFixed(4), events: res.events, frames: res.frames };
fs.writeFileSync(outPath, JSON.stringify(out));
const hist = {}; for (let i = 0; i + 1 < res.events.length; i++) { const e = res.events[i]; hist[e.viseme] = (hist[e.viseme] || 0) + 1; }
console.log(JSON.stringify({ dur: res.durationSec.toFixed(2), first: +times[0].toFixed(1), median: out.computeMsMedian, rtf: out.rtfMedian, events: res.events.length, hist }));
console.log(res.events.map((e) => e.t.toFixed(2) + ':' + e.viseme).join(' '));
