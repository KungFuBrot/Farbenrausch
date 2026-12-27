#!/usr/bin/env bash
# Builds build/Farbenrausch-<version>.apk without Gradle, only with a JDK (17) and the Android SDK. On Windows run it in Git Bash.
# FARBENRAUSCH_KEY may name a key.properties (storeFile, storePassword, keyAlias, keyPassword). Without it the
# file ~/keys/farbenrausch/key.properties is used if there is one, otherwise the debug key of the Android SDK.
set -euo pipefail
cd "$(dirname "$0")/.."

path() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
SDK="$(path "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}")"
JDK="$(path "${JAVA_HOME:?Set JAVA_HOME to a JDK}")"
TOOLS="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-35/android.jar"
BAT=""; [ -f "$TOOLS/d8.bat" ] && BAT=".bat"
export JAVA_HOME="$JDK"

VERSION="$(sed -n "s/^export const VERSION = '\(.*\)';/\1/p" web/js/pages.js)"
IFS=. read -r major minor patch <<<"$VERSION"
CODE=$((major * 10000 + minor * 100 + patch))

OUT=build/android
rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex" "$OUT/assets"
cp -r web "$OUT/assets/web"
# The service worker and the web manifest have no use inside the app.
rm "$OUT/assets/web/sw.js" "$OUT/assets/web/manifest.webmanifest"
sed -i '/rel="manifest"/d' "$OUT/assets/web/index.html"

"$TOOLS/aapt2" compile --dir android/res -o "$OUT/res.zip"
"$TOOLS/aapt2" link -o "$OUT/base.apk" --manifest android/AndroidManifest.xml -I "$JAR" \
  --version-code "$CODE" --version-name "$VERSION" "$OUT/res.zip"
"$JDK/bin/javac" -source 8 -target 8 -Xlint:all,-options -encoding UTF-8 -cp "$JAR" -d "$OUT/classes" $(find android/src -name '*.java')
"$JDK/bin/jar" cf "$OUT/classes.jar" -C "$OUT/classes" .
"$TOOLS/d8$BAT" --release --min-api 26 --lib "$JAR" --output "$OUT/dex" "$OUT/classes.jar"
(cd "$OUT/dex" && "$TOOLS/aapt" add ../base.apk classes.dex >/dev/null)
# Not with aapt2 -A, which writes paths with backslashes on Windows.
(cd "$OUT" && "$TOOLS/aapt" add base.apk $(find assets -type f) >/dev/null)

APK="build/Farbenrausch-$VERSION.apk"
"$TOOLS/zipalign" -f 4 "$OUT/base.apk" "$APK"
KEY="${FARBENRAUSCH_KEY:-$HOME/keys/farbenrausch/key.properties}"
if [ -f "$KEY" ]; then
  get() { sed -n "s/^$1=//p" "$KEY" | tr -d '\r'; }
  export STORE_PASS="$(get storePassword)" KEY_PASS="$(get keyPassword)"
  "$TOOLS/apksigner$BAT" sign --ks "$(get storeFile)" --ks-pass env:STORE_PASS --ks-key-alias "$(get keyAlias)" --key-pass env:KEY_PASS "$APK"
  echo "Signed with the release key."
else
  "$TOOLS/apksigner$BAT" sign --ks "$(path "$HOME")/.android/debug.keystore" --ks-pass pass:android --ks-key-alias androiddebugkey "$APK"
  echo "Signed with the DEBUG key: for trying out only."
fi
rm -f "$APK.idsig"
ls -la "$APK"
