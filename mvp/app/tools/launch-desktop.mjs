#!/usr/bin/env node
// CatMaster 桌面快速啟動器（CR-0036 Fast Launch／CR-0037 首次建立進度）
// 原始碼沒變：直接開 Electron，不重建 dist。
// 原始碼有變或第一次啟動：照樣立刻開 Electron，由 Electron 視窗先顯示「正在建立模型…」進度卡，再於主程序內執行 vite build，完成後載入 App。
// 用法：node tools/launch-desktop.mjs [--build]（--build 強制重建）[--dry-run]（只檢查、不開視窗）
import { spawn } from 'node:child_process';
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

const builtAt = Math.min(fileMtime(distIndex), fileMtime(distAssets));
const srcAt = latestSourceMtime();
const distFresh = builtAt > 0 && builtAt >= srcAt;
const needBootBuild = forceBuild || !distFresh;
const buildReason = forceBuild ? 'forced' : builtAt <= 0 ? 'dist-missing' : !distFresh ? 'source-changed' : 'up-to-date';

const electronPath = require('electron');
// --dry-run：只檢查「這次啟動會不會需要建立模型」與 Electron 路徑，不真的開視窗（給 QA／自我檢查用）
if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({ wouldBuild: needBootBuild, buildReason, builtAt, srcAt, electronPath, appDir }));
  process.exit(0);
}

if (needBootBuild) console.log('CatMaster：' + (buildReason === 'dist-missing' ? '第一次啟動' : '原始碼已更新') + '，正在建立模型（進度會顯示在 CatMaster 視窗中）…');
const child = spawn(electronPath, [appDir], {
  cwd: appDir, stdio: 'inherit',
  env: { ...process.env, CATMASTER_BOOT_BUILD: needBootBuild ? '1' : '0' },
});
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
child.on('error', (err) => { console.error('無法啟動 Electron：' + err.message); process.exit(1); });
