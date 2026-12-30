import {initProfile,profile} from '../lib/profile.js'
let profileReady
import {surveys,initSurveys} from "../lib/surveys.js"
let surveyReady
import {partnerStats} from '../lib/partner.js'
import {hub,initHub} from '../lib/hub.js'
import {session,database} from '../lib/session.js'
import {sameOrigin,playerApp,ownerOperation} from '../lib/security.js'
import {initVenues,venues,readPhoto} from '../lib/venues.js'
import {calendar,initCalendar} from '../lib/calendar.js'
import {payment,paymentMode} from '../lib/payments.js'
let ready,hubReady,calendarReady
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(!['POST','GET'].includes(req.method))return res.status(405).json({})
  if(req.method==='POST'&&(!sameOrigin(req)||req.headers['x-slotzo']!=='1'))return res.status(403).json({})
  try{
    if(playerApp(req)&&ownerOperation(req))return res.status(403).json({error:'Venue management is available on the website.'})
    const directory=req.method==='GET'&&req.query.view==='directory'
    const availability=req.method==='GET'&&req.query.view==='availability'
    const user=directory||availability?null:await session(req)
    const owner=user?.account
    const photo=req.method==='GET'&&req.query.view==='photo'
    if(!directory&&!photo&&!availability&&!owner)return res.status(401).json({})
    if(req.query.view==='payment'&&req.method==='GET')return res.json({mode:paymentMode()})
    const sql=await database()
    const query=(q,args=[])=>sql.unsafe(q,args)
    ready??=initVenues(query).catch(err=>{ready=null;throw err})
    await ready
    if(!directory&&!photo)await (calendarReady??=initCalendar(query).catch(err=>{calendarReady=null;throw err}))
    if(availability){
      const [status,data]=await calendar(query,{account:null},'GET',{venue:req.query.venue,day:req.query.day})
      return res.status(status).json(status===200?data.map(({hour,booked})=>({hour,booked})):data)
    }
    if(req.query.view==='analytics'){
      if(req.method!=='GET')return res.status(405).json({})
      return res.json(await partnerStats(query,owner))
    }
    if(req.query.view==='profile'||req.query.view==='surveys'){
      await (profileReady??=initProfile(query).catch(err=>{profileReady=null;throw err}))
      if(req.query.view==='profile'){
        const [status,result]=await profile(query,user,req.method,req.body||{})
        return res.status(status).json(result)
      }
      const [details]=await query('select display_name from slotzo_private.player_details where account=$1',[owner])
      user.username=details?.display_name||(user.username.startsWith('google-')?'Player':user.username)
      await (surveyReady??=initHub(query).then(()=>initSurveys(query)).catch(err=>{surveyReady=null;throw err}))
      const [status,result]=await sql.begin(tx=>surveys((q,args=[])=>tx.unsafe(q,args),user,req.method,req.body||{}))
      return res.status(status).json(result)
    }
    if(req.query.view==='hub'){
      await (hubReady??=initHub(query).catch(err=>{hubReady=null;throw err}))
      const [status,result]=await sql.begin(tx=>hub((q,args=[])=>tx.unsafe(q,args),user,req.method,req.method==='GET'?req.query:req.body||{}))
      return res.status(status).json(result)
    }
    if(photo){
      const file=await readPhoto(query,owner||null,req.query.venue,req.query.photo)
      if(!file)return res.status(404).end()
      res.setHeader('Content-Type','image/jpeg')
      return res.status(200).end(file)
    }
    if(req.query.view==='payment'){
      if(!paymentMode())return res.status(503).json({error:'Razorpay is not configured.'})
      const [code,result]=await sql.begin(tx=>payment((q,args)=>tx.unsafe(q,args),owner,req.body||{}))
      return res.status(code).json(result)
    }
    if(owner&&owner===process.env.SLOTZO_ADMIN_ID&&req.method==='POST'&&req.body?.adminEdit&&req.body?.id){
      const [target]=await query('select owner from slotzo_private.venues where id::text=$1',[req.body.id])
      if(!target)return res.status(404).json({})
      const [status,data]=await venues(query,target.owner,'POST',req.body)
      return res.status(status).json(data)
    }
    const [status,data]=req.query.view==='calendar'
      ?req.method==='GET'?await calendar(query,user,'GET',{...req.query,view:req.query.mode}):await sql.begin(tx=>calendar((q,args=[])=>tx.unsafe(q,args),user,'POST',req.body||{}))
      :await venues(query,owner,req.method,req.body||{})
    res.status(status).json(data)
  }catch{res.status(503).json({})}
}
