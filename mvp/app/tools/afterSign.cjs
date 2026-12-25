// afterSign hook (macOS): fail the build unless the app is properly Developer ID signed.
//
// CR-0046（v1.21.2）:
//  - Authority must be "Developer ID Application" (LiteSpring team K8297225LD), not ad-hoc.
//  - Hardened runtime flag must be set.
//  - Every nested binary must pass `codesign --verify --deep --strict`.
//  - Entitlements must stay minimal (no disable-library-validation).
//  - Launch gate: run the signed bundle with ELECTRON_RUN_AS_NODE=1 so dyld really loads the
//    Electron Framework under hardened runtime (no window is opened). This is the check that
//    caught the v1.20.0/v1.21.0 ad-hoc crash; it must pass for the Developer ID build too.
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const EXPECTED_TEAM = 'K8297225LD';

function codesignInfo(appPath) {
  const r = spawnSync('codesign', ['-dvvv', appPath], { encoding: 'utf8' });
  return `${r.stdout || ''}${r.stderr || ''}`;
}

module.exports = async function afterSign(context) {
  if (context.electronPlatformName !== 'darwin') return;

  const productName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${productName}.app`);
  const info = codesignInfo(appPath);
  const authority = /^Authority=Developer ID Application: .+\((K[0-9A-Z]+)\)$/m.exec(info);
  if (!authority) {
    throw new Error(`afterSign: app is not signed with a Developer ID Application certificate:\n${info}`);
  }
  if (authority[1] !== EXPECTED_TEAM) {
    throw new Error(`afterSign: unexpected Developer ID team ${authority[1]} (expected ${EXPECTED_TEAM})`);
  }
  if (!/^TeamIdentifier=K[0-9A-Z]+$/m.test(info)) {
    throw new Error(`afterSign: TeamIdentifier missing from signature:\n${info}`);
  }
  if (!/flags=.*\bruntime\b/.test(info)) {
    throw new Error(`afterSign: hardened runtime flag is not set:\n${info}`);
  }

  const ent = spawnSync('codesign', ['-d', '--entitlements', ':-', appPath], { encoding: 'utf8' });
  const entText = `${ent.stdout || ''}${ent.stderr || ''}`;
  if (/disable-library-validation/.test(entText)) {
    throw new Error('afterSign: app still carries com.apple.security.cs.disable-library-validation');
  }
  if (!/device\.audio-input/.test(entText)) {
    throw new Error('afterSign: microphone entitlement (com.apple.security.device.audio-input) is missing');
  }

  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], { stdio: 'inherit' });

  // Launch gate: Node mode, no window, Electron Framework must load through dyld.
  const exe = path.join(appPath, 'Contents', 'MacOS', productName);
  const got = execFileSync(exe, ['-e', 'process.stdout.write(String(process.versions.electron))'], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    encoding: 'utf8',
    timeout: 30000,
  }).trim();
  if (!/^\d+\.\d+\.\d+/.test(got)) {
    throw new Error(`afterSign: signed app failed launch gate: unexpected output ${JSON.stringify(got)}`);
  }
  console.log(`  • afterSign gate ok: Developer ID (${authority[1]}), hardened runtime, launch gate Electron ${got}`);
};
