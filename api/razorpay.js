import {recordTransfer} from '../lib/route.js'
import {settle,initInstant} from '../lib/instant.js'
import {database} from '../lib/session.js'
import {payment,paymentMode} from '../lib/payments.js'
import {createHmac,timingSafeEqual} from 'node:crypto'

export const config={api:{bodyParser:false}}
export default async function handler(req,res){
 if(req.method!=='POST')return res.status(405).end()
 const secret=process.env.RAZORPAY_WEBHOOK_SECRET
 if(!secret||paymentMode()!=='live')return res.status(503).end()
 const signature=req.headers['x-razorpay-signature']
 if(typeof signature!=='string'||!/^[a-f0-9]{64}$/.test(signature))return res.status(401).end()
 const parts=[]
 let length=0
 for await(const chunk of req){
  length+=chunk.length
  if(length>524288)return res.status(413).end()
  parts.push(Buffer.from(chunk))
 }
 const raw=Buffer.concat(parts)
 const expected=createHmac('sha256',secret).update(raw).digest()
 if(!timingSafeEqual(expected,Buffer.from(signature,'hex')))return res.status(401).end()
 try{
  const event=JSON.parse(raw)
  if(['transfer.processed','transfer.failed'].includes(event.event)){
    const sql=await database()
    await recordTransfer((s,args)=>sql.unsafe(s,args),event)
    return res.status(204).end()
  }
  if(!['payment_link.paid','payment_link.cancelled','payment_link.expired'].includes(event.event))return res.status(204).end()
  const id=event.payload.payment_link.entity.id
  const sql=await database()
  await initInstant((s,args=[])=>sql.unsafe(s,args))
  const resultNow=await settle(sql,id)
   if(resultNow){
     if(resultNow.status==='pending')throw Error('Awaiting capture')
     return res.status(204).end()
   }
  await sql.begin(async tx=>{
   const [row]=await tx`SELECT venue,day::text,hour,player FROM slotzo_private.calendar WHERE payment_link=${id} AND NOT paid FOR UPDATE`
   if(!row)return
   const [,result]=await payment((q,args)=>tx.unsafe(q,args),row.player,{...row,action:'verify'})
   if(!result.paid&&!result.closed)throw Error('Awaiting reconciliation')
  })
  return res.status(204).end()
 }catch{return res.status(503).end()}
}
