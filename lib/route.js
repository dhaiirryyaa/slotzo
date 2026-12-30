import {razorpay} from './payments.js'

// Server-managed mapping by venue UUID. 100 basis points = 1%.
// Freeze the split when creating the checkout, before money is collected.
export function splitFor(venue,gross){
 const config=process.env.RAZORPAY_ROUTE_VENUES
 if(!config)return null
 const item=JSON.parse(config)[venue]
 if(!item)return null
 const {account,bps}=item
 if(!/^acc_[A-Za-z0-9]{14}$/.test(account)||!Number.isInteger(bps)||bps<0||bps>=10000)
   throw Error('Invalid Route configuration')
 const amount=gross-Math.round(gross*bps/10000)
 if(amount<1)throw Error('Invalid transfer amount')
 return {account,amount}
}

export async function initRoute(q){
 await q(`CREATE TABLE IF NOT EXISTS slotzo_private.splits(
   checkout uuid PRIMARY KEY REFERENCES slotzo_private.checkouts(id),
   recipient text NOT NULL,amount integer NOT NULL CHECK(amount>0),
   payment text UNIQUE,transfer text UNIQUE,state text NOT NULL DEFAULT 'waiting')`)
 await q('ALTER TABLE slotzo_private.splits ENABLE ROW LEVEL SECURITY')
}

// Claim in a committed statement before calling Route. An ambiguous timeout
// requires reconciliation, never blindly replay a money transfer.
export async function dispatch(q,link,gateway=razorpay){
 const [row]=await q(`UPDATE slotzo_private.splits s SET state='sending'
   FROM slotzo_private.checkouts x WHERE s.checkout=x.id AND x.link=$1
   AND x.status='confirmed' AND s.state='waiting' AND s.payment IS NOT NULL
   RETURNING s.*`,[link])
 if(!row)return
 try{
   const result=await gateway('/payments/'+row.payment+'/transfers',{transfers:[{
     account:row.recipient,amount:row.amount,currency:'INR',notes:{booking:row.checkout}
   }]},true)
   const t=result.items?.[0]
   if(result.items?.length!==1||!/^trf_[A-Za-z0-9]+$/.test(t?.id)||t.amount!==row.amount||
      t.currency!=='INR'||t.recipient!==row.recipient||t.source!==row.payment)throw Error('Transfer mismatch')
   await q('UPDATE slotzo_private.splits SET state=$2,transfer=$3 WHERE checkout=$1',[row.checkout,t.status,t.id])
   if(t.status==='failed')console.error('Route transfer failed',row.checkout)
 }catch{
   await q("UPDATE slotzo_private.splits SET state='review' WHERE checkout=$1",[row.checkout])
   console.error('Route transfer requires review',row.checkout)
 }
}
