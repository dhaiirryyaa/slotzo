#!/bin/bash
set -eu
cd "$(dirname "$0")"
build=$(mktemp -d)
tools=$ANDROID_HOME/build-tools/35.0.0
jar=$ANDROID_HOME/platforms/android-35/android.jar
mkdir -p "$build/res/drawable-nodpi" "$build/classes"
cp ../public/icon-192.png "$build/res/drawable-nodpi/icon.png"
for n in {1..9}; do cp "../public/$n.jpg" "$build/res/drawable-nodpi/photo$n.jpg"; done
"$tools/aapt2" compile --dir "$build/res" -o "$build/res.zip"
"$tools/aapt2" link -I "$jar" --manifest AndroidManifest.xml --java "$build" -o "$build/base.apk" "$build/res.zip"
javac -encoding UTF-8 --release 8 -cp "$jar" -d "$build/classes" Main.java "$build/in/slotzo/mobile/R.java"
"$tools/d8" --min-api 26 --lib "$jar" --output "$build" "$build"/classes/in/slotzo/mobile/*.class
(cd "$build" && zip -q base.apk classes.dex)
"$tools/zipalign" -f 4 "$build/base.apk" "$build/aligned.apk"
key="$HOME/.android/slotzo-debug.keystore"
if [ ! -f "$key" ]; then
 keytool -genkeypair -keystore "$key" -alias slotzo -storepass android -keypass android -keyalg RSA -validity 10000 -dname "CN=SlotZo Debug"
fi
"$tools/apksigner" sign --ks "$key" --ks-pass pass:android --out "$build/SlotZo.apk" "$build/aligned.apk"
"$tools/apksigner" verify --verbose "$build/SlotZo.apk"
echo "$build/SlotZo.apk"
