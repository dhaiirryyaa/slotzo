import {session,database} from '../lib/session.js'
import {sameOrigin} from '../lib/security.js'
import {initVenues,venues} from '../lib/venues.js'
let ready
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(!['POST','GET'].includes(req.method))return res.status(405).json({})
  if(req.method==='POST'&&(!sameOrigin(req)||req.headers['x-slotzo']!=='1'))return res.status(403).json({})
  try{
    const directory=req.method==='GET'&&req.query.view==='directory'
    const owner=directory?null:(await session(req))?.account
    if(!directory&&!owner)return res.status(401).json({})
    const sql=await database()
    const query=(q,args=[])=>sql.unsafe(q,args)
    ready??=initVenues(query).catch(err=>{ready=null;throw err})
    await ready
    const [status,data]=await venues(query,owner,req.method,req.body||{})
    res.status(status).json(data)
  }catch{res.status(503).json({})}
}
