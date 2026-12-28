#!/usr/bin/env node
// CR-0048（v1.21.5）：產生 electron-updater 的 GitHub Releases 通道描述檔。
//   macOS： latest-mac.yml（指向已簽章、已公證、已 staple 的 .app 壓成的 zip）
//   Windows：latest.yml（指向 NSIS 安裝檔 CatMaster-Setup-<version>.exe；portable 版不參與自動更新）
// 用法：
//   node tools/make-update-yml.mjs mac <CatMaster-x.y.z-macOS-arm64.zip> <version> [--out <dir>]
//   node tools/make-update-yml.mjs win <CatMaster-Setup-x.y.z.exe> <version> [--out <dir>]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const [kind, artifact, version, ...rest] = process.argv.slice(2);
if (!kind || !artifact || !version || !['mac', 'win'].includes(kind)) {
  console.error('usage: node tools/make-update-yml.mjs <mac|win> <artifact> <version> [--out <dir>]');
  process.exit(2);
}
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error('invalid version: ' + version);
  process.exit(2);
}
if (kind === 'mac' && !/\.zip$/i.test(artifact)) {
  console.error('mac channel must point to the update .zip (not the DMG)');
  process.exit(2);
}
if (kind === 'win' && !/Setup/i.test(path.basename(artifact))) {
  console.error('win channel must point to the NSIS Setup installer (not the portable exe)');
  process.exit(2);
}
if (!fs.existsSync(artifact)) {
  console.error('artifact not found: ' + artifact);
  process.exit(1);
}
let outDir = path.dirname(path.resolve(artifact));
for (let i = 0; i < rest.length; i++) {
  if (rest[i] === '--out' && rest[i + 1]) outDir = path.resolve(rest[++i]);
}
const name = path.basename(artifact);
const hash = crypto.createHash('sha512');
let size = 0;
await new Promise((resolve, reject) => {
  fs.createReadStream(artifact)
    .on('data', (c) => { hash.update(c); size += c.length; })
    .on('end', resolve)
    .on('error', reject);
});
const sha512 = hash.digest('base64');
const file = kind === 'mac' ? 'latest-mac.yml' : 'latest.yml';
const releaseDate = new Date().toISOString();
const yml = [
  `version: ${version}`,
  'files:',
  `  - url: ${name}`,
  `    sha512: ${sha512}`,
  `    size: ${size}`,
  `path: ${name}`,
  `sha512: ${sha512}`,
  `releaseDate: '${releaseDate}'`,
  '',
].join('\n');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, file), yml);
console.log(`${file}: ${name} ${size} bytes sha512=${sha512.slice(0, 16)}… -> ${path.join(outDir, file)}`);
