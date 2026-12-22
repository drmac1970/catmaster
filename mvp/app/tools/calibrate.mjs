// CatMaster CR-0012：替某個系統 TTS 聲音自動產生對嘴 profile（不需人工標註、不需網路）。
// 做法：用該聲音念出持續的「啊 / 衣 / 嗚 / 欸 / 喔 / 嗯」（英文聲音用對應母音字），取響亮段落的 MFCC 平均當各類別中心。
// 用法（macOS）：node calibrate.mjs <say 聲音名稱> <zh|en> <輸出 profile.json> [暫存夾]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { readWav } from './wav.mjs';
import { createMfcc, resample, DEFAULT_CFG } from '../src/lipsync/mfcc.js';

const [voice, lang, outPath, tmpArg] = process.argv.slice(2);
const TEXT = {
  zh: { aa: '啊，啊，啊，啊，啊，啊', ih: '衣，衣，衣，衣，衣，衣', ou: '嗚，嗚，嗚，嗚，嗚，嗚', ee: '欸，欸，欸，欸，欸，欸', oh: '喔，喔，喔，喔，喔，喔', nn: '嗯，嗯，嗯，嗯，嗯，嗯' },
  en: { aa: 'spa. ma. pa. father. calm. ah.', ih: 'see. me. tea. bee. key. eve.', ou: 'too. you. moo. who. boo. shoe.', ee: 'bed. red. said. head. eh. pet.', oh: 'go. no. so. oh. low. toe.', nn: 'hmm. mmm. hmm. mmm.' },
}[lang];
if (!voice || !TEXT || !outPath) { console.error('用法：node calibrate.mjs <聲音> <zh|en> <out.json>'); process.exit(1); }
const tmp = tmpArg || fs.mkdtempSync(path.join(os.tmpdir(), 'cm-cal-'));
fs.mkdirSync(tmp, { recursive: true });
const cfg = DEFAULT_CFG, N = cfg.sampleCount, sr = cfg.targetSampleRate, mfcc = createMfcc(cfg);
const classes = {}, all = [], counts = {};
const t0 = Date.now();
for (const [cls, text] of Object.entries(TEXT)) {
  const wav = path.join(tmp, cls + '.wav');
  execFileSync('say', ['-v', voice, '-o', wav, '--file-format=WAVE', '--data-format=LEF32@22050', text]);
  const { sampleRate, pcm } = readWav(wav); const x = resample(pcm, sampleRate, sr);
  const hop = 160, rows = [], dbs = [];
  for (let c = N / 2; c + N / 2 < x.length; c += hop) {
    let s = 0; for (let i = c - 240; i < c + 240; i++) s += x[i] * x[i];
    dbs.push({ c, db: 10 * Math.log10(s / 480 + 1e-12) });
  }
  const peak = Math.max(...dbs.map((d) => d.db));
  for (const { c, db } of dbs) if (db > peak - (cls === 'nn' ? 14 : 12)) rows.push(Array.from(mfcc(x.subarray(c - N / 2, c + N / 2))));
  const mean = rows[0].map((_, i) => rows.reduce((a, r) => a + r[i], 0) / rows.length);
  classes[cls] = mean.map((v) => +v.toFixed(4)); counts[cls] = rows.length; all.push(...rows);
}
const K = cfg.mfccNum;
const means = Array.from({ length: K }, (_, i) => all.reduce((a, r) => a + r[i], 0) / all.length);
const stds = Array.from({ length: K }, (_, i) => Math.sqrt(all.reduce((a, r) => a + (r[i] - means[i]) ** 2, 0) / all.length) || 1);
const prof = { format: 'catmaster-lipsync-profile', version: 1, name: 'tts-' + voice.replace(/\s.*$/, '') + '-' + lang, voice, lang, createdBy: 'tools/calibrate.mjs (CR-0012)', cfg, classes, means: means.map((v) => +v.toFixed(4)), stds: stds.map((v) => +v.toFixed(4)), frameCounts: counts };
fs.writeFileSync(outPath, JSON.stringify(prof, null, 1));
console.log(JSON.stringify({ out: outPath, ms: Date.now() - t0, counts }));
