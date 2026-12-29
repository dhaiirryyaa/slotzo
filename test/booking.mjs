import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {initVenues} from '../lib/venues.js'
import {initCalendar,calendar} from '../lib/calendar.js'
import retired from '../api/bookings.js'

const db=new PGlite()
const query=async(q,args)=>(await db.query(q,args)).rows
await query('create schema slotzo_private')
await initVenues(query)
await initCalendar(query)
await initCalendar(query)
const [owner,player,other,venue]=Array.from({length:4},()=>randomUUID())
await query("insert into slotzo_private.venues(id,owner,name,sport,area,address,price,hours,phone,published) values($1,$2,'Court','Badminton','City','Road',500,'9-12','1234567890',true)",[venue,owner])
const day=new Date(Date.now()+86400000*2).toISOString().slice(0,10)
const call=(account,action,view)=>calendar(query,{account,username:'Player'},action?'POST':'GET',{venue,day,hour:9,endHour:12,price:500,action,view})
assert.equal((await call(other,'range'))[0],409)
assert.equal((await call(owner,'range'))[1].opened,3)
const [first,second]=await Promise.all([call(player,'book'),call(other,'book')])
assert.equal(first[0],200)
assert.equal(second[0],409)
const ref=first[1].reference
assert.ok(ref)
assert.equal(first[1].amount,500)
assert.equal(first[1].name,'Court')
assert.equal((await call(owner,'range'))[0],409)
assert.equal((await call(owner,null,'owner'))[1][0].reference,ref)
assert.equal((await call(player,null,'mine'))[1][0].reference,ref)
assert.equal((await call(player,'cancel'))[0],200)
assert.equal((await call(player,null,'history'))[1][0].reference,ref)
assert.notEqual((await call(other,'book'))[1].reference,ref)
await db.close()
retired({method:'POST'},{setHeader(){},status(n){assert.equal(n,410);return this},json(){}})
