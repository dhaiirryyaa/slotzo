import {session,database,cookie,digest} from '../lib/session.js'
import {register,updates} from '../lib/push.js'
export default async function alerts(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='POST'||req.headers['x-slotzo-alerts']!=='1')return res.status(405).end()
  const user=await session(req)
  if(!user||req.body?.account!==user.account)return res.status(401).end()
  const sql=await database()
  const {token,since}=req.body||{}
  if(typeof token==='string'&&token&&process.env.VERCEL_ENV==='production')await register(sql,token,digest(req.cookies[cookie]))
  const start=Number.isSafeInteger(since)?since:Date.now()
  const row=await updates((query,args)=>sql.unsafe(query,args),user.account,start)
  res.json({...row,account:user.account})
}
