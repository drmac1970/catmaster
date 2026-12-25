#!/usr/bin/env node
// CatMaster CR-0036：桌面快速啟動器
// 以前每次啟動都是 `npm run desktop` → `vite build && electron .`，原始碼沒改也要重跑一次完整建置與 npm 包裝，白等好幾秒。
// 現在先比對原始碼與 dist 的時間戳：沒有變更就直接開 Electron（0 秒建置），有變更才重建。
// 用法：node tools/launch-desktop.mjs [--build]（--build 強制重建）
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const distIndex = path.join(appDir, 'dist', 'index.html');
const distAssets = path.join(appDir, 'dist', 'assets');
const forceBuild = process.argv.includes('--build');

function fileMtime(p) {
  try { return fs.statSync(p).mtimeMs; } catch { return 0; }
}
function newestMtime(root, latest = 0) {
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return latest; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name.startsWith('.')) continue;
    if (e.name.includes('.bak-')) continue;
    const p = path.join(root, e.name);
    if (e.isDirectory()) latest = newestMtime(p, latest);
    else if (e.isFile()) latest = Math.max(latest, fileMtime(p));
  }
  return latest;
}

function latestSourceMtime() {
  let latest = 0;
  for (const f of ['index.html', 'vite.config.js', 'package.json', 'package-lock.json']) latest = Math.max(latest, fileMtime(path.join(appDir, f)));
  latest = newestMtime(path.join(appDir, 'src'), latest);
  latest = newestMtime(path.join(appDir, 'public'), latest);
  return latest;
}

let rebuilt = false;
function ensureDist() {
  const builtAt = Math.min(fileMtime(distIndex), fileMtime(distAssets));
  const srcAt = latestSourceMtime();
  if (!forceBuild && builtAt > 0 && builtAt >= srcAt) return true; // dist 已是最新
  console.log('前端原始碼有變更，重新建置（vite build）…');
  const viteBin = path.join(appDir, 'node_modules', 'vite', 'bin', 'vite.js');
  const r = spawnSync(process.execPath, [viteBin, 'build'], { cwd: appDir, stdio: 'inherit' });
  if (r.status !== 0) { console.error('建置失敗，請看上方訊息。'); process.exit(r.status || 1); }
  rebuilt = true;
  return true;
}

ensureDist();

const electronPath = require('electron');
// --dry-run：只檢查「這次啟動會不會重建」與 Electron 路徑，不真的開視窗（給 QA／自我檢查用）
if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({ rebuilt, electronPath, appDir }));
  process.exit(0);
}
const child = spawn(electronPath, [appDir], { cwd: appDir, stdio: 'inherit', env: process.env });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
child.on('error', (err) => { console.error('無法啟動 Electron：' + err.message); process.exit(1); });
