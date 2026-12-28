import postgres from 'postgres'
import {session} from '../lib/session.js'
import {init,run} from '../lib/bookings.js'
import {sameOrigin} from '../lib/security.js'
let sql,ready
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  const url=process.env.POSTGRES_URL||process.env.DATABASE_URL
  if(!url)return res.status(503).json({mode:'local'})
  if(!['GET','POST','DELETE'].includes(req.method))return res.status(405).end()
  if(req.method!=='GET' && (req.headers['x-slotzo']!=='1' || !sameOrigin(req)))return res.status(403).json({error:'Invalid request origin.'})
  try{
    const owner=(await session(req))?.account
    if(!owner)return res.status(401).json({error:'Sign in first'})
    sql??=postgres(url,{prepare:false,max:2,idle_timeout:15,connect_timeout:6,ssl:'require',onnotice:()=>{}})
    const query=(q,args=[])=>sql.unsafe(q,args)
    ready??=init(query).catch(e=>{ready=null;throw e})
    await ready
    const input=req.method==='GET'?{id:req.query.id===undefined?undefined:Number(req.query.id),d:req.query.d}:req.body
    if(req.method!=='GET' && (!input || typeof input!=='object'))return res.status(400).json({error:'Invalid booking data.'})
    const [status,result]=await run(query,owner,req.method,input||{})
    res.status(status).json(result)
  }catch(e){console.error('Booking database error',e.code);res.status(503).json({error:'Unavailable'})}
}
