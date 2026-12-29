import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Run the same in-document cache used by the WebView with a controlled network.
const replies=[]
let now=1000
const context={
  AbortSignal:{},navigator:{userAgent:''},location:{pathname:'/',search:''},URLSearchParams,
  document:{querySelector:()=>({content:'development'}),addEventListener(){}},
  window:{addEventListener(){}},setInterval(){},Date:{now:()=>now},
  fetch:()=>new Promise(resolve=>replies.push(rows=>resolve({ok:true,json:()=>rows})))
}
const cache=runInNewContext(readFileSync('public/mobile.js','utf8')+';directoryData',context)
const first=cache.get()
assert.equal(cache.get(),first)
assert.equal(replies.length,1)
replies.shift()(['A'])
assert.deepEqual(await first,['A'])
assert.deepEqual(await cache.get(),['A'])
assert.equal(replies.length,0)
now+=31000
const stale=cache.get()
assert.deepEqual(cache.peek(),['A'])
cache.clear()
assert.equal(cache.peek(),undefined)
const fresh=cache.get()
replies.pop()(['B'])
await fresh
replies.shift()(['old'])
await stale
assert.deepEqual(cache.peek(),['B'])

// Session bootstrap already returned this account's listings.
const owned=runInNewContext(readFileSync('public/mobile.js','utf8')+';ownerData',{...context})
owned.seed([{id:'court'}])
assert.equal((await owned.get())[0].id,'court')
assert.equal(replies.length,0)
owned.clear()
assert.equal(owned.peek(),undefined)
