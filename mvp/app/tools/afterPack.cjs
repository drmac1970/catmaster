// Ad-hoc code signature for the macOS build.
//
// An Apple Silicon build must carry at least an ad-hoc signature to launch.
// electron-builder leaves the app unsigned when no Developer ID is configured
// (mac.identity = null), so we sign the bundle here with @electron/osx-sign's
// "-" identity before the DMG is assembled. Replace this with a Developer ID
// certificate + notarization once one is available.
//
// CR-0045（v1.21.1）：ad-hoc 簽章一定要帶 `disable-library-validation`。
// 1.20.0／1.21.0 的 DMG 用 identity '-' + hardenedRuntime 簽章，但沿用了 @electron/osx-sign 的預設
// entitlements（只有 allow-jit、麥克風、相機…），沒有 `com.apple.security.cs.disable-library-validation`。
// hardened runtime 開啟時，main process 與 Electron Framework 都是 ad-hoc（Team ID 為空）但 cdhash
// 不同，dyld 會以「mapping process and mapped file (non-platform) have different Team IDs」拒絕載入
// → 使用者看到「無法打開 CatMaster，因為發生問題」。`codesign --verify` 不會抓到此問題，所以這裡
// 簽完後再用 ELECTRON_RUN_AS_NODE 實際載入一次 Framework（只跑 Node、不建視窗、不進 GUI）當閘門。
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { signApp } = require('@electron/osx-sign');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;

  const productName = context.packager.appInfo.productFilename;
  const appPath = `${context.appOutDir}/${productName}.app`;
  const entitlements = path.join(__dirname, '..', 'build', 'entitlements.mac.plist');
  // Strip extended attributes (resource forks, FinderInfo) that codesign rejects.
  execFileSync('xattr', ['-cr', appPath], { stdio: 'inherit' });
  console.log(`  • ad-hoc signing ${appPath} (entitlements: ${path.basename(entitlements)})`);
  await signApp({
    app: appPath,
    identity: '-',
    identityValidation: false,
    platform: 'darwin',
    hardenedRuntime: true,
    preAutoEntitlements: false,
    gatekeeperAssess: false,
    // 每個 binary（main、renderer/gpu/plugin helper、framework）都用同一份 entitlements，
    // 否則 helper 也會因 library validation 拒絕載入 Electron Framework。
    optionsForFile: () => ({ entitlements, hardenedRuntime: true }),
  });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], { stdio: 'inherit' });

  // 啟動閘門：模擬 dyld 載入簽章後的 app（Node 模式，不開視窗）。
  const exe = path.join(appPath, 'Contents', 'MacOS', productName);
  const got = execFileSync(exe, ['-e', 'process.stdout.write(String(process.versions.electron))'], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    encoding: 'utf8',
    timeout: 30000,
  }).trim();
  if (!/^\d+\.\d+\.\d+/.test(got)) throw new Error(`signed app failed launch gate: unexpected output ${JSON.stringify(got)}`);
  console.log(`  • launch gate ok: Electron ${got} loaded through the ad-hoc signed bundle`);
};
