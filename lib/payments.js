import {randomUUID} from 'node:crypto'
export function paymentMode(){
 const key=process.env.RAZORPAY_KEY_ID
 if(!key||!process.env.RAZORPAY_KEY_SECRET)return null
 return key.startsWith('rzp_test_')?'test':key.startsWith('rzp_live_')?'live':null
}
export async function razorpay(path,body,direct=false,key=null){
 const auth=Buffer.from(process.env.RAZORPAY_KEY_ID+':'+process.env.RAZORPAY_KEY_SECRET).toString('base64')
 const response=await fetch('https://api.razorpay.com/v1/'+(direct?'':'payment_links')+path,{
  method:body?'POST':'GET',headers:{...(key?{'X-Refund-Idempotency':key}:{}),Authorization:'Basic '+auth,'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(6500),redirect:'error'
 })
 if(!response.ok)throw Error('Payment service unavailable')
 return response.json()
}
export async function payment(q,account,{venue,day,hour,action},gateway=razorpay){
 if(!['pay','verify','stop'].includes(action)||typeof venue!=='string'||!/^[a-f0-9-]{36}$/.test(venue)||
    typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day)||!Number.isInteger(hour)||hour<0||hour>23)return [400,{}]
 const args=[venue,day,hour,account]
 const where='venue=$1 AND day=$2 AND hour=$3 AND player=$4'
 const [row]=await q('SELECT amount,paid,payment_link FROM slotzo_private.calendar WHERE '+where+' FOR UPDATE',args)
 if(!row)return [404,{}]
 if(row.paid)return [200,{paid:true}]
 const amount=row.amount*100
 let id=row.payment_link
 if(!id){
  if(action!=='pay')return [409,{}]
  const start=Date.parse(day+'T'+String(hour).padStart(2,'0')+':00:00+05:30')
  if(start<=Date.now()+16*60000)return [409,{error:'Online checkout closes 16 minutes before play.'}]
  const link=await gateway('',{amount,currency:'INR',accept_partial:false,reference_id:randomUUID(),
   description:'SlotZo reservation '+day+' '+hour+':00 IST',expire_by:Math.floor(Math.min(start,Date.now()+1800000)/1000)})
  if(!/^plink_[a-zA-Z0-9]+$/.test(link.id)||link.amount!==amount||link.currency!=='INR')throw Error('Invalid payment link')
  id=link.id
  await q('UPDATE slotzo_private.calendar SET payment_link=$5 WHERE '+where,[...args,id])
  return [200,{url:link.short_url}]
 }
 let link=await gateway('/'+id)
 if(action==='stop'&&link.status==='created')link=await gateway('/'+id+'/cancel',{})
 if(link.id!==id||link.amount!==amount||link.currency!=='INR')throw Error('Payment mismatch')
 if(link.status==='paid'&&link.amount_paid===amount){
  if(paymentMode()==='test'){
   await q('UPDATE slotzo_private.calendar SET payment_link=NULL WHERE '+where,args)
   return [200,{simulated:true}]
  }
  await q('UPDATE slotzo_private.calendar SET paid=true WHERE '+where,args)
  return [200,{paid:true}]
 }
 if(['cancelled','expired'].includes(link.status)&&!link.amount_paid){
  await q('UPDATE slotzo_private.calendar SET payment_link=NULL WHERE '+where,args)
  return [200,{closed:true}]
 }
 return [200,{url:link.short_url}]
}
