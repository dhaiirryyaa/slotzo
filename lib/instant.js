import {splitFor,initRoute,dispatch} from './route.js'
import {randomUUID} from 'node:crypto'
import {requestHours} from '../public/hours.js'
import {installed} from './schema.js'
import {paymentMode,razorpay} from './payments.js'

export const enabled=()=>paymentMode()==='live'&&!!process.env.RAZORPAY_WEBHOOK_SECRET

export async function initInstant(q){
 if(await installed(q,['checkouts','splits']))return
 await q(`CREATE TABLE IF NOT EXISTS slotzo_private.checkouts(
   id uuid PRIMARY KEY,venue uuid REFERENCES slotzo_private.venues(id),day date NOT NULL,hour int NOT NULL,
   player uuid NOT NULL,guest text,amount int NOT NULL,selection text,link text UNIQUE NOT NULL,
   expires timestamptz NOT NULL,status text NOT NULL DEFAULT 'pending',refund text)`)
 await q('ALTER TABLE slotzo_private.checkouts ENABLE ROW LEVEL SECURITY')
 await q('CREATE INDEX IF NOT EXISTS checkout_slot ON slotzo_private.checkouts(venue,day,hour,status)')
 await initRoute(q)
 await q('CREATE INDEX IF NOT EXISTS checkout_player ON slotzo_private.checkouts(player,status)')
}
const validDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
const start=(d,h)=>Date.parse(d+'T00:00:00+05:30')+h*3600000
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x)
export async function availability(q,{venue,day,group}){
 if(!uuid(venue)||!validDay(day))return [400,{}]
 const courts=await q(`SELECT v.id,v.hours,
  ARRAY(SELECT c.hour FROM slotzo_private.calendar c WHERE c.venue=v.id AND c.day=$2 AND (player IS NOT NULL OR block_reason IS NOT NULL)
    UNION SELECT hour FROM slotzo_private.checkouts WHERE venue=v.id AND day=$2 AND status='pending' AND expires>now()) AS busy
  FROM slotzo_private.venues a JOIN slotzo_private.venues v ON v.owner=a.owner
  WHERE a.id=$1 AND a.published AND v.published AND (a.id=v.id OR ($3 AND a.info->>'court'<>'' AND v.info->>'court'<>''
    AND lower(trim(a.name))=lower(trim(v.name)) AND lower(trim(a.address))=lower(trim(v.address)) AND lower(trim(a.sport))=lower(trim(v.sport))))
  ORDER BY v.id`,[venue,day,group==='1'])
 return [200,courts.flatMap(c=>requestHours(c.hours,day).filter(h=>!c.busy.includes(h)&&start(day,h)>Date.now()+16*60000)
   .map(hour=>({venue:c.id,hour,booked:false})))]
}
export async function deskRows(q,venue,day,rows){
 const [v]=await q('SELECT hours FROM slotzo_private.venues WHERE id=$1',[venue])
 const held=await q("SELECT hour,'Checkout' AS state FROM slotzo_private.checkouts WHERE venue=$1 AND day=$2 AND status='pending' AND expires>now()",[venue,day])
 const result=rows.filter(r=>!['Pending','Open'].includes(r.state))
 for(const hour of requestHours(v.hours,day)){
   if(!result.some(r=>r.hour===hour&&r.state!=='Cancelled'))result.push(held.find(r=>r.hour===hour)||{hour,state:start(day,hour)<=Date.now()?'Past':start(day,hour)<=Date.now()+16*60000?'Closing':'Open'})
 }
 return result.sort((a,b)=>a.hour-b.hour)
}
export const outstanding=(q,player)=>q(`SELECT x.id,x.day::text,x.hour,x.amount,x.status,v.name,x.selection,x.expires<=now() AS expired
 FROM slotzo_private.checkouts x JOIN slotzo_private.venues v ON x.venue=v.id WHERE x.player=$1
 AND (x.status IN ('refunding','failed','refunded') OR (x.status='pending' AND x.day>=current_date-1))
 ORDER BY x.day DESC,x.hour`,[player])

// The caller runs each operation in a transaction. Serialize competing starts per venue.
export async function begin(q,user,b,gateway=razorpay){
 const {venue,day,hour,price,court=null,packageName=null,coupon=""}=b
 if(!uuid(venue)||!validDay(day)||!Number.isInteger(hour)||!Number.isInteger(price)||start(day,hour)>Date.now()+366*86400000)return [400,{}]
 const [v]=await q('SELECT hours,info,price FROM slotzo_private.venues WHERE id=$1 AND published AND owner<>$2 FOR UPDATE',[venue,user.account])
 const tiers=v?.info.packages||[]
 if(!v||!requestHours(v.hours,day).includes(hour)||(v.info.court||null)!==court||
    !(tiers.length?tiers.some(p=>p.name===packageName&&p.price===price):packageName===null&&price===v.price))return [409,{error:'Availability or pricing changed. Refresh this venue.'}]
 const expires=Math.floor(Math.min(Date.now()+20*60000,start(day,hour))/1000)
 if(start(day,hour)<=Date.now()+16*60000)return [409,{error:'Online checkout closes 16 minutes before play.'}]
 const [,free]=await availability(q,{venue,day})
 if(!free.some(r=>r.hour===hour))return [409,{error:'This slot is unavailable. Check Bookings for an existing checkout.'}]
 let finalPrice=price
 let appliedCoupon=""
 if(typeof coupon==='string'&&coupon.trim()){
   const code=coupon.trim().toUpperCase().slice(0,24)
   try{
     const [offer]=await q(`SELECT percent,code FROM slotzo_private.venue_offers
       WHERE venue=$1 AND kind='Offer' AND active=true AND upper(code)=$2
       AND start_date<=$3::date AND end_date>=$3::date AND percent BETWEEN 1 AND 99 LIMIT 1`,[venue,code,day])
     if(!offer)return [400,{error:'Invalid or expired coupon code for this date.'}]
     finalPrice=Math.max(1,Math.round(price*(100-Number(offer.percent))/100))
     appliedCoupon=offer.code+' (-'+offer.percent+'%)'
   }catch{
     return [400,{error:'Coupon validation unavailable.'}]
   }
 }
 const split=splitFor(venue,finalPrice*100)
 const id=randomUUID()
 const link=await gateway('',{
   amount:finalPrice*100,currency:'INR',accept_partial:false,reference_id:id,expire_by:expires,
   description:'SlotZo '+day+' '+hour+':00 IST'+(appliedCoupon?' '+appliedCoupon:''),
   callback_url:'https://slotzo.in/?verify='+id,callback_method:'get'
 })
 if(!/^plink_[a-zA-Z0-9]+$/.test(link.id)||link.amount!==finalPrice*100||link.currency!=='INR'||!link.short_url)throw Error('Invalid link')
 await q(`INSERT INTO slotzo_private.checkouts(id,venue,day,hour,player,guest,amount,selection,link,expires)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10))`,[id,venue,day,hour,user.account,user.username,finalPrice,[court,packageName,appliedCoupon].filter(Boolean).join(' · ')||null,link.id,expires])
 if(split)await q('INSERT INTO slotzo_private.splits(checkout,recipient,amount) VALUES($1,$2,$3)',[id,split.account,split.amount])
 return [200,{id,url:link.short_url,amount:finalPrice}]
}

// Lock the attempt before checking the gateway. A repeated webhook cannot book or refund twice.
export async function reconcile(q,linkId,stop=false,gateway=razorpay){
 const [x]=await q('SELECT *,day::text AS date FROM slotzo_private.checkouts WHERE link=$1 FOR UPDATE',[linkId])
 if(!x)return null
 if(x.status!=='pending'&&x.status!=='refunding')return {status:x.status}
 const set=async(status,refund=null)=>{
   await q('UPDATE slotzo_private.checkouts SET status=$2,refund=$3 WHERE id=$1',[x.id,status,refund])
   return {status}
 }
 if(x.refund){
   const r=await gateway('/refunds/'+x.refund,null,true)
   if(r.id!==x.refund)throw Error('Wrong refund')
   return set(r.status==='processed'?'refunded':r.status==='failed'?'failed':'refunding',r.id)
 }
 let link=await gateway('/'+linkId)
 if(stop&&link.status==='created')link=await gateway('/'+linkId+'/cancel',{})
 if(link.id!==linkId||link.amount!==x.amount*100||link.currency!=='INR'||link.reference_id!==x.id)throw Error('Mismatched checkout')
 if(['cancelled','expired'].includes(link.status)&&!link.amount_paid)return set('closed')
 if(link.status!=='paid'||link.amount_paid!==link.amount)return {status:'pending',url:link.short_url,amount:x.amount}
 const pid=link.payments?.find(p=>p.status==='captured'&&p.amount===link.amount)?.payment_id
 if(!/^pay_[a-zA-Z0-9]+$/.test(pid))throw Error('Missing capture')
 const [v]=await q('SELECT published,hours FROM slotzo_private.venues WHERE id=$1 FOR UPDATE',[x.venue])
 if(x.status==='pending'&&v.published&&requestHours(v.hours,x.date).includes(x.hour)&&start(x.date,x.hour)>Date.now()){
   const rows=await q(`INSERT INTO slotzo_private.calendar AS c(venue,day,hour,player,guest,amount,selection,booking_id,payment_link,paid)
    SELECT venue,day,hour,player,guest,amount,selection,id,link,true FROM slotzo_private.checkouts
    WHERE id=$1 AND expires>clock_timestamp()
    ON CONFLICT(venue,day,hour) DO UPDATE SET player=excluded.player,guest=excluded.guest,amount=excluded.amount,
    selection=excluded.selection,booking_id=excluded.booking_id,payment_link=excluded.payment_link,paid=true
    WHERE c.player IS NULL AND c.block_reason IS NULL RETURNING booking_id`,[x.id])
   if(rows.length){
     await q('UPDATE slotzo_private.splits SET payment=$2 WHERE checkout=$1',[x.id,pid])
     return set('confirmed')
   }
 }
 // Persist the refund decision before contacting the gateway, even if its response is lost.
 if(x.status==='pending')return set('refunding')
 const refund=await gateway('/payments/'+pid+'/refund',{amount:link.amount,speed:'normal'},true,x.id)
 if(refund.payment_id!==pid||refund.amount!==link.amount||!/^rfnd_[a-zA-Z0-9]+$/.test(refund.id))throw Error('Wrong refund')
 return set(refund.status==='processed'?'refunded':refund.status==='failed'?'failed':'refunding',refund.id)
}

export async function settle(sql,linkId,stop=false){
 const run=()=>sql.begin(tx=>reconcile((s,args)=>tx.unsafe(s,args),linkId,stop))
 const result=await run()
 if(result?.status==='confirmed')await dispatch((s,args)=>sql.unsafe(s,args),linkId)
 return result?.status==='refunding'?run():result
}
