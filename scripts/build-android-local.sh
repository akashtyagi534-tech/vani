#!/usr/bin/env bash
# Local release build for Vani (works on a normal Linux/macOS box and on Termux/Android).
# Usage: bash scripts/build-android-local.sh
set -euo pipefail

cd "$(dirname "$0")/.."

# ── Toolchain defaults (override by exporting before running) ────────────────
if [ -z "${ANDROID_HOME:-}" ] && [ -d "$HOME/android-sdk" ]; then
  export ANDROID_HOME="$HOME/android-sdk"
fi
if [ -n "${ANDROID_HOME:-}" ]; then
  export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
fi
if [ -z "${JAVA_HOME:-}" ] && [ -d /data/data/ai.antigem/files/usr/lib/jvm/java-21-openjdk ]; then
  export JAVA_HOME=/data/data/ai.antigem/files/usr/lib/jvm/java-21-openjdk
fi

# ── Release keystore (kept outside the repo, never committed) ────────────────
if [ -z "${VANI_KEYSTORE_PATH:-}" ] && [ -f "$HOME/.vani-keystore/keystore.env" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$HOME/.vani-keystore/keystore.env"
  set +a
fi

VERSION=$(node -p "require('./package.json').version")
export VANI_VERSION_NAME="${VANI_VERSION_NAME:-$VERSION}"
export VANI_VERSION_CODE="${VANI_VERSION_CODE:-0}"

echo "==> Vani v$VANI_VERSION_NAME (versionCode suffix $VANI_VERSION_CODE)"
if [ -n "${VANI_KEYSTORE_PATH:-}" ]; then
  echo "==> Release keystore: $VANI_KEYSTORE_PATH (alias ${VANI_KEY_ALIAS:-vani})"
else
  echo "==> No keystore env found — APK will be debug-signed"
fi

pnpm build
pnpm sync:android

# On Termux/Android arm64, AGP's bundled x86_64 aapt2 cannot run; use the native one.
GRADLE_EXTRA=()
if [ "$(uname -o 2>/dev/null || true)" = "Android" ] && command -v aapt2 >/dev/null 2>&1; then
  GRADLE_EXTRA+=("-Pandroid.aapt2FromMavenOverride=$(command -v aapt2)")
fi

(cd android && ./gradlew --no-daemon assembleRelease bundleRelease "${GRADLE_EXTRA[@]}")

APK="android/app/build/outputs/apk/release/app-release.apk"
AAB="android/app/build/outputs/bundle/release/app-release.aab"
mkdir -p artifacts
cp "$APK" "artifacts/Vani-v$VANI_VERSION_NAME.apk"
(cd artifacts && sha256sum "Vani-v$VANI_VERSION_NAME.apk" > "Vani-v$VANI_VERSION_NAME.apk.sha256")
if [ -f "$AAB" ]; then
  cp "$AAB" "artifacts/Vani-v$VANI_VERSION_NAME.aab"
  (cd artifacts && sha256sum "Vani-v$VANI_VERSION_NAME.aab" > "Vani-v$VANI_VERSION_NAME.aab.sha256")
  ls -lh "artifacts/Vani-v$VANI_VERSION_NAME.aab"
fi
ls -lh "artifacts/Vani-v$VANI_VERSION_NAME.apk"
echo "==> Done: artifacts/Vani-v$VANI_VERSION_NAME.apk (+ .aab)"
