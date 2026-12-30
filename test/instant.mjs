import {initArena} from '../lib/arena.js'
import {horizon} from '../lib/horizon.js'
import {dispatch} from '../lib/route.js'
import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {initVenues} from '../lib/venues.js'
import {initCalendar,calendar} from '../lib/calendar.js'
import {initInstant,begin,reconcile,availability,deskRows} from '../lib/instant.js'
for(const bps of [800,900,1000]){
const db=new PGlite()
const q=async(s,a)=>(await db.query(s,a)).rows
await q('create schema slotzo_private')
await initVenues(q)
await initCalendar(q)
await initInstant(q)
const owner=randomUUID(),venue=randomUUID(),user={account:randomUUID(),username:'Test'}
const day=new Date(Date.now()+2*86400000).toISOString().slice(0,10)
await q("insert into slotzo_private.venues(id,owner,name,sport,area,address,price,hours,phone,published) values($1,$2,'Court','Badminton','City','Road',500,'Mon–Sun · 07:00 – 22:00','1234567890',true)",[venue,owner])
const free=async()=>(await availability(q,{venue,day}))[1].map(x=>x.hour)
assert.equal((await free()).length,15)
assert.equal((await deskRows(q,venue,day,[])).length,15)
const snapshot=async()=> (await horizon(q,owner)).get(venue)
const before=await snapshot()
assert.ok(before.next&&before.weekend)
assert.equal((await horizon(q,user.account)).size,0)
let link,refunds=0
const gateway=async(path,body,direct,key)=>{
 if(!path)return link={...body,id:'plink_'+body.description.split(' ').at(-2).split(':')[0],short_url:'https://rzp.io/test'}
 if(direct){
   assert.equal(path,'/payments/pay_test/refund')
   assert.equal(body.amount,50000)
   assert.equal(key,link.reference_id)
   refunds++
   return {id:'rfnd_123',payment_id:'pay_test',amount:50000,status:'processed'}
 }
 return {...link,status:'paid',amount_paid:50000,payments:[{payment_id:'pay_test',status:'captured',amount:50000}]}
}
const recipient='acc_1234567890ABCD'
process.env.RAZORPAY_ROUTE_VENUES=JSON.stringify({[venue]:{account:recipient,bps}})
let sends=0
const send=()=>dispatch(q,link.id,async(path,body)=>{
 sends++
 assert.equal(path,'/payments/pay_test/transfers')
 const t=body.transfers[0]
 assert.equal(t.account,recipient)
 assert.equal(t.amount,50000-5*bps)
 return {items:[{id:'trf_test',source:'pay_test',currency:'INR',amount:t.amount,recipient,status:'pending'}]}
})
const pay=(hour,price=500)=>begin(q,user,{venue,day,hour,price},gateway)
const verify=()=>reconcile(q,link.id,false,gateway)
assert.equal((await pay(6))[0],409)
assert.equal((await pay(9,1))[0],409)
assert.equal((await pay(9))[0],200)
await send();assert.equal(sends,0)
assert(!(await free()).includes(9))
assert.equal((await snapshot()).available,before.available-1)
assert.equal((await pay(9))[0],409)
assert.equal((await q('select * from slotzo_private.calendar')).length,0)
assert.equal((await verify()).status,'confirmed')
assert.equal((await verify()).status,'confirmed')
assert.equal((await q('select paid from slotzo_private.calendar'))[0].paid,true)
await send();await send()
assert.equal(sends,1)
assert.equal((await q('select transfer from slotzo_private.splits'))[0].transfer,'trf_test')
await pay(10)
await calendar(q,{account:owner},'POST',{venue,day,hour:10,endHour:12,action:'block',reason:'Walk-in'})
assert(!(await free()).includes(11))
assert.equal((await verify()).status,'refunding')
await calendar(q,{account:owner},'POST',{venue,day,hour:10,action:'release'})
assert.equal((await verify()).status,'refunded')
assert.equal((await verify()).status,'refunded')
assert.equal(refunds,1)
assert.equal((await snapshot()).available,before.available-2)
await send();assert.equal(sends,1)
assert.equal((await q('select * from slotzo_private.calendar where player is not null')).length,1)
console.log('Simulation',bps/100+'%',{venue:500-bps/20,commission:bps/20,refund:500,sends,refunds})
await initArena(q)
await q(`INSERT INTO slotzo_private.venue_offers(venue,owner,kind,title,start_date,end_date,code,percent)
 VALUES($1,$2,'Offer','Weekday',$3,$3,'PLAY',10)`,[venue,owner,day])
const discount=code=>begin(q,user,{venue,day,hour:21,price:500,coupon:code},async(_,body)=>{
  assert.equal(body.amount,45000)
  return {...body,id:'plink_discount',short_url:'https://rzp.io/test'}
})
assert.equal((await discount('unknown'))[0],400)
assert.equal((await discount('play'))[1].amount,450)
await db.close()
}
