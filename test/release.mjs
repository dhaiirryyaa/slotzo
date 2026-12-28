import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'
const manifest=readFileSync('android/AndroidManifest.xml','utf8')
const release=JSON.parse(readFileSync('public/android-release.json','utf8'))
assert.equal(release.versionCode,Number(manifest.match(/android:versionCode="(\d+)"/)[1]))
assert.equal(release.versionName,manifest.match(/android:versionName="([^"]+)"/)[1])
assert.match(release.versionName,/^\d+([.]\d+){1,2}$/)
assert.ok(release.minimumVersionCode>=1 && release.minimumVersionCode<=release.versionCode)
assert.ok(release.notes.trim())
assert.ok(statSync('public/SlotZo-'+release.versionName+'.apk').size>0)
