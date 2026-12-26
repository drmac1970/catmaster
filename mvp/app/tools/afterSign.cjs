// afterSign hook (macOS): fail the build unless the app is properly Developer ID signed.
//
// CR-0046（v1.21.2）:
//  - Authority must be "Developer ID Application" (a real team), not ad-hoc; every nested
//    helper / framework must carry the same TeamIdentifier as the main executable.
//  - CR-0046（v1.21.3）removes the Team ID from all public text; CSC_TEAM_ID can pin it at build time.
//  - Hardened runtime flag must be set.
//  - Every nested binary must pass `codesign --verify --deep --strict`.
//  - Entitlements must stay minimal (no disable-library-validation).
//  - Launch gate: run the signed bundle with ELECTRON_RUN_AS_NODE=1 so dyld really loads the
//    Electron Framework under hardened runtime (no window is opened). This is the check that
//    caught the v1.20.0/v1.21.0 ad-hoc crash; it must pass for the Developer ID build too.
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

// Optional: pin the expected team at build time via CSC_TEAM_ID (never hardcoded in the repo).
const EXPECTED_TEAM = process.env.CSC_TEAM_ID || null;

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
  const team = /^TeamIdentifier=(K[0-9A-Z]+)$/m.exec(info);
  if (!team || team[1] !== authority[1]) {
    throw new Error(`afterSign: TeamIdentifier missing or does not match the signing authority:\n${info}`);
  }
  if (EXPECTED_TEAM && team[1] !== EXPECTED_TEAM) {
    throw new Error(`afterSign: unexpected Developer ID team ${team[1]} (expected ${EXPECTED_TEAM})`);
  }
  // Every nested app bundle / framework must be signed by the same team.
  const nestedBundles = execFileSync('find', [path.join(appPath, 'Contents'), '-type', 'd', '-name', '*.app', '-o', '-type', 'd', '-name', '*.framework'], { encoding: 'utf8' })
    .split('\n').filter((x) => x && x !== path.join(appPath, 'Contents', 'MacOS') && !x.includes('.framework/Versions'));
  for (const bundle of nestedBundles) {
    const t = /^TeamIdentifier=(K[0-9A-Z]+)$/m.exec(codesignInfo(bundle));
    if (!t || t[1] !== team[1]) {
      throw new Error(`afterSign: nested bundle is not signed by team ${team[1]}: ${bundle}`);
    }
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
  console.log(`  • afterSign gate ok: Developer ID, hardened runtime, ${nestedBundles.length} nested bundles same team, launch gate Electron ${got}`);
};
