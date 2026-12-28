#!/bin/bash
set -eu
cd "$(dirname "$0")"
build=$(mktemp -d)
tools=$ANDROID_HOME/build-tools/35.0.0
jar=$ANDROID_HOME/platforms/android-36/android.jar
mkdir -p "$build/res/drawable-nodpi" "$build/classes"
cp -R drawable "$build/res/"
manifest=AndroidManifest.xml
if [ "${1:-}" = partner ]; then
  manifest=PartnerManifest.xml
  cp partner-icon.xml "$build/res/drawable/icon.xml"
else
  cp ../public/icon-192.png "$build/res/drawable-nodpi/icon.png"
fi
cp ../public/icons/*.png "$build/res/drawable-nodpi/"
mkdir -p "$build/res/raw"
cp ../public/icons/LICENSE.txt "$build/res/raw/sport_icons_license.txt"
for n in {1..9}; do cp "../public/$n.jpg" "$build/res/drawable-nodpi/photo$n.jpg"; done
"$tools/aapt2" compile --dir "$build/res" -o "$build/res.zip"
"$tools/aapt2" link -I "$jar" --manifest "$manifest" --custom-package in.slotzo.mobile --java "$build" -o "$build/base.apk" "$build/res.zip"
javac -encoding UTF-8 --release 8 -cp "$jar" -d "$build/classes" Main.java "$build/in/slotzo/mobile/R.java"
"$tools/d8" --min-api 26 --lib "$jar" --output "$build" "$build"/classes/in/slotzo/mobile/*.class
if [ -n "${BUNDLETOOL:-}" ]; then
  "$tools/aapt2" convert --output-format proto -o "$build/proto.apk" "$build/base.apk"
  mkdir -p "$build/module/manifest" "$build/module/dex"
  unzip -q "$build/proto.apk" -d "$build/module"
  mv "$build/module/AndroidManifest.xml" "$build/module/manifest/"
  cp "$build/classes.dex" "$build/module/dex/"
  (cd "$build/module" && zip -qr ../module.zip .)
  java -jar "$BUNDLETOOL" build-bundle --modules="$build/module.zip" --output="$build/SlotZo.aab"
  if [ -n "${UPLOAD_KEY:-}" ]; then
    jarsigner -keystore "$UPLOAD_KEY" -storepass:file "$UPLOAD_PASSWORD_FILE" "$build/SlotZo.aab" slotzo
    jarsigner -verify "$build/SlotZo.aab"
  fi
  java -jar "$BUNDLETOOL" validate --bundle="$build/SlotZo.aab"
  echo "$build/SlotZo.aab"
fi
(cd "$build" && zip -q base.apk classes.dex)
"$tools/zipalign" -f 4 "$build/base.apk" "$build/aligned.apk"
key="$HOME/.android/slotzo-debug.keystore"
if [ ! -f "$key" ]; then
 keytool -genkeypair -keystore "$key" -alias slotzo -storepass android -keypass android -keyalg RSA -validity 10000 -dname "CN=SlotZo Debug"
fi
"$tools/apksigner" sign --ks "$key" --ks-pass pass:android --out "$build/SlotZo.apk" "$build/aligned.apk"
"$tools/apksigner" verify --verbose "$build/SlotZo.apk"
echo "$build/SlotZo.apk"
