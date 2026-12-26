#!/usr/bin/env bash
# CatMaster macOS release pipeline — CR-0046
#
# Developer ID sign (electron-builder, hardened runtime) → notarize + staple the .app →
# build the DMG from the stapled app → notarize + staple the DMG → verify → SHA256SUMS-macOS.txt.
#
# The build always runs in a clean staging copy (outside any FileProvider / iCloud-synced
# folder such as ~/Desktop, which re-adds FinderInfo xattrs that codesign rejects).
# Final artifacts (DMG, SHA256SUMS-macOS.txt, logs) are copied back to ./release/.
#
# Usage:
#   tools/release-mac.sh [all|build|notarize-app|dmg|notarize-dmg|verify]
#
# Required environment for notarization (never stored in the repo):
#   APPLE_API_KEY      path to the App Store Connect API key (.p8)
#   APPLE_API_KEY_ID   key id
#   APPLE_API_ISSUER   issuer id
# Optional:
#   CSC_NAME              signing identity, with or without the "Developer ID Application: " prefix
#                         (default: first "Developer ID Application" identity in the login keychain)
#   CATMASTER_STAGE_DIR   reuse a fixed staging directory across stage invocations
set -euo pipefail

SRC_DIR="$PWD"
STAGE_SPEC="${1:-all}"
VERSION="$(node -e "console.log(JSON.parse(require('fs').readFileSync('package.json','utf8')).version)")"
if [ -z "${CSC_NAME:-}" ]; then
  # Pick the first Developer ID Application identity installed in the keychain.
  CSC_NAME="$(security find-identity -v -p codesigning 2>/dev/null \
    | sed -n 's/^[[:space:]]*[0-9]*) [0-9A-F]* "\(.*\)"$/\1/p' \
    | grep -m1 '^Developer ID Application: ' || true)"
fi
: "${CSC_NAME:?no Developer ID Application signing identity found; install one in the keychain or set CSC_NAME}"
CSC_NAME="${CSC_NAME#Developer ID Application: }"
CSC_ID="Developer ID Application: ${CSC_NAME}"
OWN_STAGE=0

if [ -n "${CATMASTER_STAGE_DIR:-}" ]; then
  STAGE_DIR="$CATMASTER_STAGE_DIR"
  mkdir -p "$STAGE_DIR"
else
  STAGE_DIR="$(mktemp -d "${TMPDIR:-/private/tmp}/catmaster-release-${VERSION}.XXXXXX")"
  OWN_STAGE=1
fi

APP_DIR="$STAGE_DIR/app"
RELEASE_DIR="$APP_DIR/release"
APP="$RELEASE_DIR/mac-arm64/CatMaster.app"
DMG="$RELEASE_DIR/CatMaster-${VERSION}-macOS-arm64.dmg"
SUMS="$RELEASE_DIR/SHA256SUMS-macOS.txt"
LOGS="$RELEASE_DIR/logs"

prepare_stage() {
  if [ -d "$APP_DIR/node_modules" ]; then return; fi
  echo "== staging clean copy in $APP_DIR =="
  mkdir -p "$APP_DIR"
  local items=(package.json package-lock.json vite.config.js index.html src electron public assets build tools node_modules)
  local item
  for item in "${items[@]}"; do
    if [ -e "$SRC_DIR/$item" ]; then
      cp -Rc "$SRC_DIR/$item" "$APP_DIR/$item"
    fi
  done
  cp -Rc "$SRC_DIR"/.gitignore "$APP_DIR/" 2>/dev/null || true
  # Strip any xattrs copied from a synced folder; codesign rejects FinderInfo / FileProvider attrs.
  xattr -cr "$APP_DIR"
  mkdir -p "$RELEASE_DIR"
}

cleanup_stage() {
  if [ "$OWN_STAGE" = "1" ] && [ -n "${STAGE_DIR:-}" ]; then rm -rf "$STAGE_DIR"; fi
}
trap cleanup_stage EXIT

prepare_stage
cd "$APP_DIR"
mkdir -p "$LOGS"

need_notary_env() {
  : "${APPLE_API_KEY:?set APPLE_API_KEY to the App Store Connect API key (.p8) path}"
  : "${APPLE_API_KEY_ID:?set APPLE_API_KEY_ID}"
  : "${APPLE_API_ISSUER:?set APPLE_API_ISSUER}"
  [ -f "$APPLE_API_KEY" ] || { echo "APPLE_API_KEY file not found: $APPLE_API_KEY" >&2; exit 1; }
}

notary_submit() { # $1 = file (zip or dmg), $2 = log file
  local file="$1" log="$2"
  set +e
  xcrun notarytool submit "$file" --wait --key "$APPLE_API_KEY" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER" 2>&1 | tee "$log"
  local rc=${PIPESTATUS[0]}
  set -e
  if [ "$rc" -ne 0 ] || ! grep -q "status: Accepted" "$log"; then
    echo "NOTARIZATION FAILED — see $log" >&2
    exit 1
  fi
}

publish_artifacts() {
  mkdir -p "$SRC_DIR/release/logs"
  cp -f "$DMG" "$SRC_DIR/release/"
  cp -f "$SUMS" "$SRC_DIR/release/"
  cp -f "$LOGS"/*.log "$SRC_DIR/release/logs/" 2>/dev/null || true
  echo "artifacts copied to $SRC_DIR/release/"
}

stage_build() {
  echo "== build $VERSION (Developer ID: $CSC_NAME) =="
  npm run build
  CSC_NAME="$CSC_NAME" npx electron-builder --mac --arm64 --dir --publish never 2>&1 | tee "$LOGS/build.log"
  [ -d "$APP" ] || { echo "missing $APP" >&2; exit 1; }
}

stage_notarize_app() {
  need_notary_env
  [ -d "$APP" ] || { echo "missing $APP (run build first)" >&2; exit 1; }
  local zip="$LOGS/CatMaster-${VERSION}-app-notarize.zip"
  rm -f "$zip"
  echo "== notarize app =="
  ditto -c -k --keepParent "$APP" "$zip"
  notary_submit "$zip" "$LOGS/notary-app.log"
  rm -f "$zip"
  xcrun stapler staple "$APP"
  xcrun stapler validate "$APP"
}

stage_dmg() {
  [ -d "$APP" ] || { echo "missing $APP (run build + notarize-app first)" >&2; exit 1; }
  xcrun stapler validate "$APP" || { echo "app is not stapled; run notarize-app first" >&2; exit 1; }
  echo "== build DMG from stapled app =="
  rm -f "$DMG"
  CSC_NAME="$CSC_NAME" npx electron-builder --mac dmg --arm64 --publish never --prepackaged "$APP" 2>&1 | tee "$LOGS/dmg.log"
  [ -f "$DMG" ] || { echo "missing $DMG" >&2; exit 1; }
  # Sign the disk image itself so `spctl -a -t open --context context:primary-signature` can
  # assess it (an unsigned DMG is "rejected: no usable signature" even when notarized).
  # This invalidates any earlier staple, so notarize-dmg always runs after this step.
  echo "== sign DMG (Developer ID: $CSC_ID) =="
  codesign --force --timestamp --sign "$CSC_ID" "$DMG"
  codesign --verify --verbose=2 "$DMG"
}

stage_notarize_dmg() {
  need_notary_env
  [ -f "$DMG" ] || { echo "missing $DMG (run dmg first)" >&2; exit 1; }
  echo "== notarize DMG =="
  notary_submit "$DMG" "$LOGS/notary-dmg.log"
  xcrun stapler staple "$DMG"
  xcrun stapler validate "$DMG"
  hdiutil verify "$DMG"
}

stage_verify() {
  [ -f "$DMG" ] || { echo "missing $DMG" >&2; exit 1; }
  local mnt tmp got
  mnt="$(mktemp -d "${TMPDIR:-/private/tmp}/catmaster-mnt.XXXXXX")"
  tmp="$(mktemp -d "${TMPDIR:-/private/tmp}/catmaster-q.XXXXXX")"
  cleanup_verify() {
    hdiutil detach "$mnt" -quiet 2>/dev/null || true
    rm -rf "$mnt" "$tmp"
  }
  trap 'cleanup_verify; cleanup_stage' EXIT

  echo "== verify signed + stapled app ($APP) =="
  codesign --verify --deep --strict --verbose=2 "$APP"
  xcrun stapler validate "$APP"
  spctl --assess --type execute -vv "$APP"

  echo "== mount DMG and verify =="
  hdiutil attach "$DMG" -nobrowse -readonly -mountpoint "$mnt" -quiet
  local app_in_dmg="$mnt/CatMaster.app"
  codesign -dvvv "$app_in_dmg" 2>&1 | tee "$LOGS/codesign-dmg-app.log"
  codesign --verify --deep --strict --verbose=2 "$app_in_dmg"
  xcrun stapler validate "$app_in_dmg"
  spctl --assess --type execute -vv "$app_in_dmg"
  echo "== entitlements (main executable) =="
  codesign -d --entitlements :- "$app_in_dmg" 2>&1 | tee "$LOGS/entitlements-main.log"
  echo "== DMG checks =="
  xcrun stapler validate "$DMG"
  spctl -a -t open --context context:primary-signature -vv "$DMG" 2>&1 | tee "$LOGS/spctl-dmg.log"

  echo "== launch gate on DMG-mounted app (headless Node mode) =="
  got="$(ELECTRON_RUN_AS_NODE=1 "$app_in_dmg/Contents/MacOS/CatMaster" -e 'process.stdout.write(String(process.versions.electron))')"
  echo "Electron $got loaded through the notarized app"
  case "$got" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "launch gate failed: $got" >&2; exit 1;; esac

  echo "== quarantine simulation (Safari flag) on a copy =="
  ditto "$app_in_dmg" "$tmp/CatMaster.app"
  local q="0081;$(printf '%x' "$(date +%s)");Safari;"
  xattr -cr "$tmp/CatMaster.app"
  find "$tmp/CatMaster.app" -exec xattr -w com.apple.quarantine "$q" {} \; 2>/dev/null || true
  xattr -w com.apple.quarantine "$q" "$tmp/CatMaster.app"
  spctl --assess --type execute -vv "$tmp/CatMaster.app" 2>&1 | tee "$LOGS/spctl-quarantine.log"
  xcrun stapler validate "$tmp/CatMaster.app"
  got="$(ELECTRON_RUN_AS_NODE=1 "$tmp/CatMaster.app/Contents/MacOS/CatMaster" -e 'process.stdout.write(String(process.versions.electron))')"
  echo "quarantined copy launch gate ok: Electron $got"
  case "$got" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "quarantine launch gate failed: $got" >&2; exit 1;; esac

  echo "== checksums =="
  (cd "$RELEASE_DIR" && shasum -a 256 "$(basename "$DMG")" > "$(basename "$SUMS")")
  cat "$SUMS"
  ls -l "$DMG" "$SUMS"

  cleanup_verify
  trap cleanup_stage EXIT
  publish_artifacts
}

case "$STAGE_SPEC" in
  all)
    stage_build
    stage_notarize_app
    stage_dmg
    stage_notarize_dmg
    stage_verify
    ;;
  build|notarize-app|dmg|notarize-dmg|verify)
    "stage_${STAGE_SPEC//-/_}"
    ;;
  *)
    echo "usage: $0 [all|build|notarize-app|dmg|notarize-dmg|verify]" >&2
    exit 2
    ;;
esac
