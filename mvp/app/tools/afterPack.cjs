// afterPack hook (macOS): strip extended attributes before electron-builder signs the app.
//
// History: v1.21.1 and earlier signed ad-hoc here (identity: "-") because no Developer ID
// certificate was configured. Since v1.21.2 (CR-0046) electron-builder performs the real
// Developer ID Application signing (hardened runtime) and the `afterSign` hook runs the
// verification + launch gate. Nothing is signed in this hook any more.
const { execFileSync } = require('node:child_process');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;

  const productName = context.packager.appInfo.productFilename;
  const appPath = `${context.appOutDir}/${productName}.app`;
  // Strip extended attributes (resource forks, FinderInfo) that codesign rejects.
  execFileSync('xattr', ['-cr', appPath], { stdio: 'inherit' });
};
