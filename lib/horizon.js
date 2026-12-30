import {requestHours} from '../public/hours.js'

// A single seven-day IST projection for discovery, weekend picks and partner totals.
// Only exceptions (bookings, blocks and active payment holds) are stored in SQL.
export async function horizon(q,owner=null,now=Date.now()){
 const dates=Array.from({length:7},(_,i)=>new Date(now+19800000+i*86400000).toISOString().slice(0,10))
 const rows=await q(`WITH busy AS (
   SELECT venue,day,hour FROM slotzo_private.calendar
   WHERE day BETWEEN $1 AND $2 AND (player IS NOT NULL OR block_reason IS NOT NULL)
   UNION ALL SELECT venue,day,hour FROM slotzo_private.checkouts
   WHERE day BETWEEN $1 AND $2 AND status='pending' AND expires>now()
 )
 SELECT v.id,v.hours,coalesce(jsonb_agg(b.day::text||':'||b.hour) FILTER(WHERE b.hour IS NOT NULL),'[]') AS occupied
 FROM slotzo_private.venues v LEFT JOIN busy b ON b.venue=v.id
 WHERE v.published AND ($3::uuid IS NULL OR v.owner=$3) GROUP BY v.id`,[dates[0],dates[6],owner])
 const result=new Map()
 for(const row of rows){
   const occupied=new Set(row.occupied)
   const summary={next:null,weekend:null,available:0}
   for(const date of dates){
     const weekend=[0,6].includes(new Date(date).getUTCDay())
     for(const hour of requestHours(row.hours,date)){
       const time=date+'T'+String(hour).padStart(2,'0')+':00'
       if(occupied.has(date+':'+hour)||Date.parse(time+':00+05:30')<=now+16*60000)continue
       summary.available++
       summary.next??=time.replace('T',' ')
       if(weekend)summary.weekend??=time.replace('T',' ')
     }
   }
   result.set(row.id,summary)
 }
 return result
}
