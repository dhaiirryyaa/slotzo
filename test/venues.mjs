import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {initVenues,venues} from '../lib/venues.js'
import {calendar,initCalendar} from '../lib/calendar.js'
const db=new PGlite()
const query=async(q,args)=>(await db.query(q,args)).rows
await query('CREATE SCHEMA slotzo_private')
await initVenues(query)
const a=randomUUID(),b=randomUUID()
const data={name:'Court',sport:'Tennis',area:'HSR',address:'Main road',price:500,hours:'9 to 5',phone:'9876543210',published:false}
const save=(owner,v)=>venues(query,owner,'POST',v)
const list=async owner=>(await venues(query,owner,'GET'))[1]
const [, {id}]=await save(a,data)
assert.equal((await list(a)).length,1)
assert.deepEqual(await list(b),[])
assert.deepEqual(await list(null),[])
const live={...data,id,published:true}
assert.equal((await save(b,live))[0],404)
assert.equal((await save(a,{...live,price:-1}))[0],400)
await save(a,live)
assert.deepEqual(await list(null),[live])
await initCalendar(query)
const slot={venue:id,day:new Date(Date.now()+86400000*2).toISOString().slice(0,10),hour:11,price:500}
const call=(account,action,extra={})=>calendar(query,{account,username:'player'},action?'POST':'GET',{...slot,action,...extra})
const c=randomUUID()
assert.equal((await call(b,'open'))[0],409)
assert.equal((await call(a,'open'))[0],200)
assert.equal((await call(b,'book',{price:1}))[0],409)
assert.equal((await call(b,'book'))[0],200)
assert.equal((await call(c,'book'))[0],409)
assert.equal((await call(a,'close'))[0],409)
assert.equal((await call(c))[1][0].guest,null)
assert.equal((await call(a,null,{view:'owner'}))[1][0].guest,'player')
assert.equal((await call(b,null,{view:'mine'}))[1][0].amount,500)
assert.equal((await call(c,'cancel'))[0],409)
assert.equal((await call(b,'cancel'))[0],200)
assert.equal((await call(a,'close'))[0],200)
await save(a,{...data,id})
assert.deepEqual(await list(null),[])
await db.close()
