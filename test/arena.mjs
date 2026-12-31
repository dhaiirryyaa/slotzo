import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {initVenues} from '../lib/venues.js'
import {initCalendar} from '../lib/calendar.js'
import {initArena,arena,venueHighlights,readMedia} from '../lib/arena.js'
import {ownerOperation} from '../lib/security.js'
const db=new PGlite()
const q=async(sql,args)=>(await db.query(sql,args)).rows
await q('create schema slotzo_private')
await initVenues(q)
await initCalendar(q)
await initArena(q)
const [owner,player,a,b,bookingId]=Array.from({length:5},()=>randomUUID())
for(const id of [a,b])await q("insert into slotzo_private.venues(id,owner,name,sport,area,address,price,hours,phone,published) values($1,$2,'Arena','Tennis','City','Road',500,'Mon–Sun · 07:00 – 22:00','1234567890',true)",[id,owner])
const get=async venue=>(await arena(q,owner,'GET',{venue}))[1]
const post=(venue,data)=>arena(q,owner,'POST',{venue,...data})
assert.ok(ownerOperation({query:{view:'arena'}}))
assert.equal((await arena(q,player,'GET',{venue:a}))[0],403)
await q('insert into slotzo_private.calendar(venue,day,hour,booking_id,player,paid) values($1,current_date,10,$2,$3,false)',[a,bookingId,player])
const archive={action:'archive',bookingId,archived:true}
assert.equal((await post(a,archive))[0],404)
await q('update slotzo_private.calendar set paid=true')
assert.equal((await post(a,archive))[0],200)
assert.equal((await get(b)).archived.length,0)
await post(b,{...archive,archived:false})
assert.equal((await get(a)).archived.length,1)
await post(a,{...archive,archived:false})
assert.equal((await get(a)).archived.length,0)
await post(a,{action:'saveOffer',title:'Weekend',start:'2026-01-01',end:'2026-01-02',percent:8})
await post(a,{action:'addMedia',title:'Court',url:'https://example.org/court.jpg'})
assert.equal((await get(a)).offers.length,1)
assert.equal((await get(a)).media.length,1)
assert.equal((await get(b)).media.length,0)
const highlights=async()=> (await venueHighlights(q,a))[1]
await q("update slotzo_private.venue_offers set start_date=current_date-1,end_date=current_date+1")
assert.equal((await highlights()).offers.length,1)
assert.equal((await highlights()).media.length,1)
assert.equal((await highlights()).archived,undefined)
await q("update slotzo_private.venue_offers set active=false")
assert.equal((await highlights()).offers.length,0)
const photo={action:'addMedia',title:'Court',upload:Buffer.from('ffd8ffe00001ffd9','hex').toString('base64')}
assert.equal((await post(a,{...photo,upload:'invalid'}))[0],400)
assert.equal((await arena(q,player,'POST',{venue:a,...photo}))[0],403)
const [,item]=await post(a,photo)
assert.ok((await highlights()).media.some(m=>m.url===item.url))
assert.equal(Buffer.from((await readMedia(q,null,item.id)).content).toString('base64'),photo.upload)
await post(a,{action:'toggleMedia',id:item.id})
assert.ok(!(await readMedia(q,player,item.id)))
assert.ok(await readMedia(q,owner,item.id))
await post(a,{action:'deleteMedia',id:item.id})
assert.ok(!(await readMedia(q,owner,item.id)))
await q("update slotzo_private.venues set published=false")
assert.equal((await highlights()).media.length,0)
await db.close()
