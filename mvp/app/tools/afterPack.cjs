// Ad-hoc code signature for the macOS build.
//
// An Apple Silicon build must carry at least an ad-hoc signature to launch.
// electron-builder leaves the app unsigned when no Developer ID is configured
// (mac.identity = null), so we sign the bundle here with @electron/osx-sign's
// "-" identity before the DMG is assembled. Replace this with a Developer ID
// certificate + notarization once one is available.
const { execFileSync } = require('node:child_process');
const { signApp } = require('@electron/osx-sign');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;

  const appPath = `${context.appOutDir}/${context.packager.appInfo.productFilename}.app`;
  // Strip extended attributes (resource forks, FinderInfo) that codesign rejects.
  execFileSync('xattr', ['-cr', appPath], { stdio: 'inherit' });
  console.log(`  • ad-hoc signing ${appPath}`);
  await signApp({
    app: appPath,
    identity: '-',
    identityValidation: false,
    platform: 'darwin',
    hardenedRuntime: true,
    preAutoEntitlements: false,
    gatekeeperAssess: false,
  });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], { stdio: 'inherit' });
};
