import {waitUntil} from '@vercel/functions'
import {wake} from '../lib/push.js'
import {overview} from '../lib/overview.js'
import {initRoles,adminUsers} from '../lib/roles.js'
let rolesReady
import {initInstant,availability as openHours,enabled,begin,settle,deskRows,outstanding} from '../lib/instant.js'
import {activity} from '../lib/progress.js'
import {initProfile,profile,publicCard} from '../lib/profile.js'
import {initArena,arena,venueHighlights,readMedia} from '../lib/arena.js'
import {initPlans,plans} from '../lib/plans.js'
import {initWallet,wallet} from '../lib/wallet.js'
let walletReady
let arenaReady,plansReady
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
    if(req.method==='GET'&&req.query.view==='publicCard'){
      const sql=await database()
      const q=(query,args=[])=>sql.unsafe(query,args)
      await (profileReady??=initProfile(q).catch(err=>{profileReady=null;throw err}))
      const card=await publicCard(q,req.query.key)
      return res.status(card?200:404).json(card||{})
    }
    const directory=req.method==='GET'&&req.query.view==='directory'
    const availability=req.method==='GET'&&req.query.view==='availability'
    const highlights=req.method==='GET'&&req.query.view==='highlights'
    const user=directory||availability||highlights?null:await session(req)
    const owner=user?.account
    const photo=req.method==='GET'&&['photo','media'].includes(req.query.view)
    if(!directory&&!photo&&!availability&&!highlights&&!owner)return res.status(401).json({})
    if(req.query.view==='payment'&&req.method==='GET')return res.json({mode:enabled()?'live':null})
    const sql=await database()
    const query=(q,args=[])=>sql.unsafe(q,args)
    if(req.method==='POST'&&(req.query.view==='profile'||req.body?.action==='applyReferral')){
      const [rate]=await query(`insert into slotzo_private.attempts as t(ip,hits,until_at) values($1,1,now()+interval '1 minute')
        on conflict(ip) do update set hits=case when t.until_at<now() then 1 else t.hits+1 end,
        until_at=case when t.until_at<now() then excluded.until_at else t.until_at end returning hits`,[req.query.view+':'+owner])
      if(rate.hits>10)return res.status(429).json({error:'Please wait a minute before trying again.'})
    }
    // Community reads use one query. Keep the full setup path for new databases.
    if(req.method==='GET'&&req.query.view==='hub'&&['games','inbox'].includes(req.query.scope)){
      try{
        const [status,result]=await hub(query,user,'GET',req.query)
        return res.status(status).json(result)
      }catch(e){if(e.code!=='42P01')throw e}
    }
    ready??=initVenues(query).catch(err=>{ready=null;throw err})
    await ready
    if(photo && req.query.view==='media'){
      await (arenaReady??=initArena(query).catch(err=>{arenaReady=null;throw err}))
      const file=await readMedia(query,owner||null,req.query.id)
      if(!file)return res.status(404).end()
      const bytes=Buffer.from(file.content)
      res.setHeader('Content-Type',file.kind==='image'?'image/jpeg':'video/mp4')
      res.setHeader('X-Content-Type-Options','nosniff')
      res.setHeader('Content-Security-Policy',"default-src 'none'; media-src 'self'; img-src 'self'")
      res.setHeader('Accept-Ranges','bytes')
      const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
      if(range){
        const start=Number(range[1]),end=Math.min(bytes.length-1,Number(range[2]||bytes.length-1))
        if(start>end){
          res.setHeader('Content-Range','bytes */'+bytes.length)
          return res.status(416).end()
        }
        res.setHeader('Content-Range',`bytes ${start}-${end}/${bytes.length}`)
        return res.status(206).end(bytes.subarray(start,end+1))
      }
      return res.status(200).end(bytes)
    }
    if(highlights){
      await (arenaReady??=initArena(query).catch(err=>{arenaReady=null;throw err}))
      const [status,result]=await venueHighlights(query,req.query.venue)
      return res.status(status).json(result)
    }
    if(!directory&&!photo)await (calendarReady??=initCalendar(query).then(()=>initInstant(query)).catch(err=>{calendarReady=null;throw err}))
    if(req.query.view==='adminUsers'){
      if(playerApp(req))return res.status(403).json({})
      await (profileReady??=initProfile(query).catch(err=>{profileReady=null;throw err}))
      await (rolesReady??=initRoles(query).catch(err=>{rolesReady=null;throw err}))
      const [code,result]=await adminUsers(query,owner,req.method,req.body||{})
      return res.status(code).json(result)
    }
    if(req.query.view==='overview'){
      if(req.method!=='GET'||playerApp(req))return res.status(403).json({})
      const [code,result]=await overview(query,owner,req.query.period)
      return res.status(code).json(result)
    }
    if(availability){
      const [code,result]=await openHours(query,req.query)
      return res.status(code).json(result)
    }
    if(req.query.view==='checkouts'&&req.method==='GET')return res.json(await outstanding(query,owner))
    if(req.query.view==='payment'&&['begin','check','abandon'].includes(req.body?.action)){
      if(!enabled())return res.status(503).json({error:'Online payments are unavailable. No booking was made.'})
      if(req.body.action!=='begin'){
        const [row]=await query('SELECT link FROM slotzo_private.checkouts WHERE id::text=$1 AND player=$2',[req.body.id,owner])
        if(!row)return res.status(404).json({})
        return res.json(await settle(sql,row.link,req.body.action==='abandon'))
      }
      const [code,result]=await sql.begin(tx=>begin((s,args=[])=>tx.unsafe(s,args),user,req.body))
      return res.status(code).json(result)
    }
    if(req.query.view==='calendar'&&req.method==='POST'&&!['cancel','block','release'].includes(req.body?.action))
      return res.status(409).json({error:'Refresh SlotZo to use instant checkout.'})
    if(req.query.view==='arena'){
      await (arenaReady??=initArena(query).catch(err=>{arenaReady=null;throw err}))
      const [status,result]=await arena(query,owner,req.method,req.method==='GET'?req.query:req.body||{})
      return res.status(status).json(result)
    }
    if(req.query.view==='wallet'){
      await (walletReady??=initWallet(query).catch(err=>{walletReady=null;throw err}))
      const [status,result]=await sql.begin(tx=>wallet((s,args=[])=>tx.unsafe(s,args),user,req.method,req.method==='GET'?req.query:req.body||{}))
      return res.status(status).json(result)
    }
    if(req.query.view==='plans'){
      await (profileReady??=initProfile(query).catch(err=>{profileReady=null;throw err}))
      await (plansReady??=initPlans(query).catch(err=>{plansReady=null;throw err}))
      const [status,result]=await plans(query,user,req.method,req.method==='GET'?req.query:req.body||{})
      return res.status(status).json(result)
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
      await (surveyReady??=initHub(query).then(()=>sql.begin(tx=>initSurveys((s,args=[])=>tx.unsafe(s,args)))).catch(err=>{surveyReady=null;throw err}))
      if(req.method==='GET'&&req.query.activity!==undefined){
        const offset=Number(req.query.activity)
        if(!Number.isSafeInteger(offset)||offset<0)return res.status(400).json({})
        return res.json(await activity(query,owner,offset))
      }
      const [status,result]=await sql.begin(tx=>surveys((q,args=[])=>tx.unsafe(q,args),user,req.method,req.body||{}))
      return res.status(status).json(result)
    }
    if(req.query.view==='hub'){
      await (hubReady??=initHub(query).catch(err=>{hubReady=null;throw err}))
      const recipients=new Set()
      const [status,result]=await sql.begin(tx=>hub((q,args=[])=>tx.unsafe(q,args),user,req.method,req.method==='GET'?req.query:req.body||{},recipients))
      if(status===200&&recipients.size)waitUntil(wake(sql,recipients).catch(()=>console.warn('Push unavailable')))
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
    if(req.query.view==='calendar'&&req.method==='GET'&&status===200){
      if(req.query.mode==='desk')return res.json(await deskRows(query,req.query.venue,req.query.day,data))
      if(['mine','owner'].includes(req.query.mode))return res.json(data.filter(r=>!r.request_id))
    }
    res.status(status).json(data)
  }catch(err){
    if(err.constraint_name==='unique_court_name')return res.status(409).json({error:'That court already exists here. Choose a different court name.'})
    console.error('venues error:', req.query.view, err?.code, err?.message)
    res.status(503).json({})
  }
}
