import postgres from 'postgres'
import {randomUUID} from 'node:crypto'
import {init,run} from '../lib/bookings.js'
let sql,ready
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  const url=process.env.POSTGRES_URL||process.env.DATABASE_URL
  if(!url)return res.status(503).json({mode:'local'})
  if(!['GET','POST','DELETE'].includes(req.method))return res.status(405).end()
  if(req.method!=='GET' && req.headers['x-slotzo']!=='1')return res.status(403).end()
  const key='__Host-slotzo'
  let owner=req.cookies?.[key]
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(owner)){
    owner=randomUUID()
    res.setHeader('Set-Cookie',key+'='+owner+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000')
  }
  try{
    sql??=postgres(url,{prepare:false,max:2,idle_timeout:15,connect_timeout:6,ssl:'require',onnotice:()=>{}})
    const query=(q,args=[])=>sql.unsafe(q,args)
    ready??=init(query).catch(e=>{ready=null;throw e})
    await ready
    const input=req.method==='GET'?{id:req.query.id===undefined?undefined:Number(req.query.id),d:req.query.d}:req.body
    const [status,result]=await run(query,owner,req.method,input||{})
    res.status(status).json(result)
  }catch(e){console.error('Booking database error',e.code);res.status(503).json({error:'Unavailable'})}
}
