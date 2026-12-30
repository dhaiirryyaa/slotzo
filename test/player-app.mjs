import assert from 'node:assert/strict'
import {playerApp,ownerOperation} from '../lib/security.js'
import {setSession,digest} from '../lib/session.js'
const web={headers:{referer:'https://slotzo.in/?owner=1'},query:{}}
assert.equal(playerApp(web),false)
for(const headers of [{'user-agent':'SlotZoAndroid/2.1'},{referer:'https://slotzo.in/mobile.html?owner=1'},{'x-slotzo-client':'player'}]){
 assert.ok(playerApp({headers}))
}
for(const action of ['mobileGoogle','mobileCode'])assert.ok(playerApp({...web,body:{action}}))
let token
const hash=setSession({setHeader(_,v){token=v.split(';')[0].split('=')[1]}},false,true)
assert.equal(hash,digest(token))
assert.ok(playerApp({...web,cookies:{'__Host-slotzo-session':token}}))
for(const mode of ['desk','owner','pastOwner'])assert.ok(ownerOperation({query:{view:'calendar',mode}}))
for(const action of ['approve','decline','open','close','block','release','range'])assert.ok(ownerOperation({query:{view:'calendar'},body:{action}}))
for(const action of ['book','request','withdraw','cancel'])assert.equal(ownerOperation({query:{view:'calendar'},body:{action}}),false)
assert.equal(ownerOperation({query:{view:'directory'}}),false)
assert.ok(ownerOperation(web))
