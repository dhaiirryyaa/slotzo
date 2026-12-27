import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {init,run} from '../lib/bookings.js'
const db=new PGlite()
const query=async(q,args)=>(await db.query(q,args)).rows
await init(query)
const a=randomUUID(), b=randomUUID(), slot={id:0,d:new Date(Date.now()+86400000).toISOString().slice(0,10),t:'09:00'}
const call=(who,method,input=slot)=>run(query,who,method,input)
assert.equal((await call(a,'POST'))[0],201)
assert.equal((await call(b,'POST'))[0],409)
assert.deepEqual(await call(b,'GET'),[200,['09:00']])
assert.deepEqual(await call(b,'GET',{}),[200,[]])
assert.equal((await call(a,'GET',{}))[1][0].total,600)
assert.equal((await call(b,'DELETE'))[0],404)
assert.equal((await call(a,'DELETE'))[0],200)
assert.equal((await call(b,'POST'))[0],201)
await db.close()
