import {initInstant} from '../lib/instant.js'
import {isPartner,partnerStats} from '../lib/partner.js'
import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {initVenues,venues,readPhoto} from '../lib/venues.js'
import {readFileSync} from 'node:fs'
import {calendar,initCalendar} from '../lib/calendar.js'
import {payment} from '../lib/payments.js'
const db=new PGlite()
const query=async(q,args)=>(await db.query(q,args)).rows
await query('CREATE SCHEMA slotzo_private')
await initVenues(query)
const a=randomUUID(),b=randomUUID()
const data={name:'Court',sport:'Tennis',area:'HSR',address:'Main road',price:500,hours:'9 to 5',phone:'9876543210',published:false}
const save=(owner,v)=>venues(query,owner,'POST',v)
const list=async owner=>(await venues(query,owner,'GET'))[1]
const [, {id}]=await save(a,data)
assert.equal(await isPartner(query,a),true)
assert.equal(await isPartner(query,b),false)
assert.equal((await list(a)).length,1)
assert.deepEqual(await list(b),[])
assert.deepEqual(await list(null),[])
const live={...data,id,published:true}
assert.equal((await save(b,live))[0],404)
assert.equal((await save(a,{...live,price:-1}))[0],400)
await save(a,live)
assert.deepEqual(await list(null),[{...live,court_group:null,info:{},photos:[]}])
const photos=[1,2].map(n=>'data:image/jpeg;base64,'+readFileSync('public/'+n+'.jpg').toString('base64'))
assert.equal((await save(a,{...live,photos}))[0],200)
const ids=(await list(null))[0].photos
assert.equal(ids.length,2)
assert.ok(await readPhoto(query,null,id,ids[0]))
assert.equal((await save(a,{...live,photos:[...ids].reverse(),published:false}))[0],200)
assert.equal(await readPhoto(query,b,id,ids[0]),null)
assert.ok(await readPhoto(query,a,id,ids[1]))
assert.deepEqual((await list(a))[0].photos,[...ids].reverse())
assert.equal((await save(a,{...live,photos:['invalid']}))[0],400)
assert.equal((await save(a,{...live,photos:Array(7).fill(ids[0])}))[0],400)
await save(a,{...live,photos:[ids[1]]})
assert.equal(await readPhoto(query,null,id,ids[0]),null)
await initCalendar(query)
await initInstant(query)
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
assert.equal((await call(null))[1][0].guest,null)
assert.equal((await call(null))[1][0].booked,true)
assert.equal((await call(a,null,{view:'owner'}))[1][0].guest,'player')
assert.equal((await call(b,null,{view:'mine'}))[1][0].amount,500)
assert.equal((await call(c,'cancel'))[0],409)
assert.equal((await call(b,'cancel'))[0],200)
assert.equal((await call(a,'close'))[0],200)
const history=async (user,view='history')=>(await call(user,null,{view}))[1]
assert.equal((await history(b))[0].amount,500)
assert.ok((await history(a,'pastOwner'))[0].cancelled)
assert.deepEqual(await history(c),[])
assert.deepEqual(await history(b,'pastOwner'),[])
await call(a,'open')
await call(b,'book')
assert.equal((await history(b)).length,1)
assert.equal((await call(b,null,{view:'mine'}))[1][0].receipt,null)
const link={id:'plink_123',amount:50000,currency:'INR',status:'created',short_url:'https://rzp.io/example'}
let creates=0
const gateway=async(path,body)=>{
 if(!path){creates++;assert.equal(body.amount,50000)}
 return link
}
const pay=(account,action)=>payment(query,account,{...slot,action,amount:1},gateway)
assert.equal((await pay(c,'pay'))[0],404)
assert.equal((await pay(b,'pay'))[1].url,link.short_url)
await pay(b,'pay')
assert.equal(creates,1)
assert.equal((await call(b,'cancel'))[0],409)
link.status='paid'
link.amount=1
await assert.rejects(pay(b,'verify'))
link.amount=link.amount_paid=50000
delete process.env.RAZORPAY_KEY_ID
assert.equal((await pay(b,'verify'))[1].paid,true)
assert.equal((await call(a,null,{view:'owner'}))[1][0].paid,true)
assert.equal((await call(b,null,{view:'mine'}))[1][0].receipt,link.id)
assert.equal((await call(b,'cancel'))[0],409)
const [stats]=await partnerStats(query,a)
assert.equal(stats.bookings,1)
assert.equal(stats.upcoming,1)
assert.equal(stats.cancelled,1)
assert.equal(stats.available,0)
assert.equal(stats.collected,'500')
assert.deepEqual(await partnerStats(query,b),[])
await save(a,{...data,id})
assert.equal(await isPartner(query,a),true)
assert.equal((await partnerStats(query,a))[0].published,false)
assert.deepEqual(await list(null),[])
await db.close()
