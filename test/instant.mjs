import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {initVenues} from '../lib/venues.js'
import {initCalendar,calendar} from '../lib/calendar.js'
import {initInstant,begin,reconcile,availability,deskRows} from '../lib/instant.js'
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
let link,refunds=0
const gateway=async(path,body,direct,key)=>{
 if(!path)return link={...body,id:'plink_'+body.description.split(' ').at(-2).split(':')[0],short_url:'https://rzp.io/test'}
 if(direct){
   assert.equal(key,link.reference_id)
   refunds++
   return {id:'rfnd_123',payment_id:'pay_test',amount:50000,status:'processed'}
 }
 return {...link,status:'paid',amount_paid:50000,payments:[{payment_id:'pay_test',status:'captured',amount:50000}]}
}
const pay=(hour,price=500)=>begin(q,user,{venue,day,hour,price},gateway)
const verify=()=>reconcile(q,link.id,false,gateway)
assert.equal((await pay(6))[0],409)
assert.equal((await pay(9,1))[0],409)
assert.equal((await pay(9))[0],200)
assert(!(await free()).includes(9))
assert.equal((await pay(9))[0],409)
assert.equal((await q('select * from slotzo_private.calendar')).length,0)
assert.equal((await verify()).status,'confirmed')
assert.equal((await verify()).status,'confirmed')
assert.equal((await q('select paid from slotzo_private.calendar'))[0].paid,true)
await pay(10)
await calendar(q,{account:owner},'POST',{venue,day,hour:10,endHour:12,action:'block',reason:'Walk-in'})
assert(!(await free()).includes(11))
assert.equal((await verify()).status,'refunding')
await calendar(q,{account:owner},'POST',{venue,day,hour:10,action:'release'})
assert.equal((await verify()).status,'refunded')
assert.equal((await verify()).status,'refunded')
assert.equal(refunds,1)
assert.equal((await q('select * from slotzo_private.calendar where player is not null')).length,1)
await db.close()
