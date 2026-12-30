import {recordTransfer} from '../lib/route.js'
import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {initVenues} from '../lib/venues.js'
import {initCalendar} from '../lib/calendar.js'
import {initInstant} from '../lib/instant.js'
import {overview} from '../lib/overview.js'
const db=new PGlite()
const q=async(sql,args)=>(await db.query(sql,args)).rows
await db.exec('create schema slotzo_private; create schema auth; create table auth.users(id uuid,email text,deleted_at timestamp); create table slotzo_private.google_accounts(id uuid)')
await initVenues(q)
await initCalendar(q)
await initInstant(q)
const [owner,player,a,b]=Array.from({length:4},()=>randomUUID())
process.env.SLOTZO_ADMIN_ID=owner
await q("insert into auth.users values($1,'player@accounts.slotzo.invalid',null),(gen_random_uuid(),'abc@example.com',null)",[player])
await q('insert into slotzo_private.google_accounts values($1)',[owner])
for(const id of [a,b])await q("insert into slotzo_private.venues(id,owner,name,sport,area,address,price,hours,phone,published,info) values($1,$2,'Arena','Tennis','City','Road',500,'Mon–Sun · 07:00 – 22:00','1234567890',true,$3)",[id,owner,JSON.stringify({court:id})])
assert.equal((await overview(q,player))[0],403)
assert.equal((await overview(q,owner,'invalid'))[0],400)
for(const [i,state] of ['processed','pending','review',null].entries()){
 const id=randomUUID(),venue=i%2?a:b
 await q("insert into slotzo_private.calendar(venue,day,hour,booking_id,player,paid,amount) values($1,(now() at time zone 'Asia/Kolkata')::date-1,$2,$3,$4,true,500)",[venue,10+i,id,player])
 if(!state)continue
 await q("insert into slotzo_private.checkouts(id,venue,day,hour,player,amount,link,expires,status) values($1,$2,current_date,$3,$4,500,$5,now(),'confirmed')",[id,venue,10+i,player,'link'+i])
 await q("insert into slotzo_private.splits(checkout,recipient,amount,state,transfer) values($1,'test',45750,$2,$3)",[id,state,'trf'+i])
}
const [,data]=await overview(q,owner,'week')
assert.equal(data.users,2)
assert.equal(data.rows.length,1)
assert.deepEqual(data.rows[0],{name:'Arena',sport:'Tennis',area:'City',courts:2,published:true,bookings:4,paid:4,revenue:200000,earned:4250,pending:4250,flagged:1,unallocated:1})
assert.equal((await overview(q,owner,'today'))[1].rows[0].bookings,0)
await q("update slotzo_private.splits set payment='pay_1' where state='pending'")
const notify=(amount,status='processed')=>recordTransfer(q,{event:'transfer.'+status,payload:{transfer:{entity:{id:'trf_1',source:'pay_1',recipient:'test',status,currency:'INR',amount}}}})
await q("update slotzo_private.splits set transfer='trf_1' where payment='pay_1'")
await notify(1)
assert.equal((await overview(q,owner))[1].rows[0].earned,4250)
await notify(45750)
await notify(45750)
await notify(45750,'failed')
assert.equal((await overview(q,owner))[1].rows[0].earned,8500)
await db.close()
