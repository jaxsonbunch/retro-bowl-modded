#!/bin/sh
# Builds Retro-Bowl-Ultimate-Android.apk. Needs a JDK plus aapt, dalvik-exchange,
# zipalign and apksigner. Sign every release with the same key, or phones will
# refuse to install it over the old one.
#   KEYSTORE=path/to/key.jks KEYSTORE_PASS=... sh build.sh
set -e
cd "$(dirname "$0")"
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
OUT=$(mktemp -d)
mkdir -p "$OUT/classes"
javac --release 8 -classpath "$JAR" -d "$OUT/classes" src/tech/rbmod/ultimate/*.java
dalvik-exchange --dex --min-sdk-version=24 --output="$OUT/classes.dex" "$OUT/classes"
aapt package -f -M AndroidManifest.xml -S res -I "$JAR" -F "$OUT/app.apk"
(cd "$OUT" && zip -q app.apk classes.dex)
zipalign -f 4 "$OUT/app.apk" "$OUT/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass "pass:$KEYSTORE_PASS" --out Retro-Bowl-Ultimate-Android.apk "$OUT/aligned.apk"
rm -rf "$OUT" Retro-Bowl-Ultimate-Android.apk.idsig
echo built Retro-Bowl-Ultimate-Android.apk
