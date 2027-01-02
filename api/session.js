import {initWallet,ensureWallet} from '../lib/wallet.js'
let walletReady
import {rememberGoogle,initProfile} from '../lib/profile.js'
import {initResets,requestPasswordReset,confirmPasswordReset} from '../lib/reset.js'
let resetsReady

import {initVenues,venues} from '../lib/venues.js'
import {database,session,cookie,digest,setSession} from '../lib/session.js'
import {OAuth2Client} from 'google-auth-library'
import {randomBytes} from 'node:crypto'
import {sameOrigin,clientIp,playerApp} from '../lib/security.js'
let venueReady
const ownerNotice='Venue accounts are available on slotzo.in in your browser. Sign in here with a player account.'
async function accountInfo(player,app=false){
  if(!player)return {googleClientId:process.env.GOOGLE_CLIENT_ID}
  const sql=await database()
  const query=(q,args=[])=>sql.unsafe(q,args)
  venueReady??=initVenues(query).catch(error=>{venueReady=null;throw error})
  await venueReady
  const [,owned]=await venues(query,player.account,'GET')
  if(app&&owned.length)return {ownerOnly:true,googleClientId:process.env.GOOGLE_CLIENT_ID}
  if(!owned.length){
    // Provision once during authenticated account setup. Profile reads stay read-only.
    try {
      await (walletReady??=initWallet(query).catch(e=>{walletReady=null;throw e}))
      await ensureWallet(query,player.account)
    } catch(e) { console.warn('Wallet setup unavailable',e.code) }
  }
  return {...player,platformAdmin:!app&&player.account===process.env.SLOTZO_ADMIN_ID,partner:owned.length>0,owned}
}
const googleClient=new OAuth2Client()
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=(code,error)=>res.status(code).json({error})
 try{
  if(req.method==='GET'&&req.query?.android==='1')return res.json({googleClientId:process.env.GOOGLE_CLIENT_ID})
  if(req.method==='GET')return res.json(await accountInfo(await session(req),playerApp(req)))
  if(req.method!=='POST'||req.headers['x-slotzo']!=='1'||!sameOrigin(req))return fail(403,'Invalid request origin.')
  const sql=await database()
  const {action,password,credential}=req.body||{}
  let username=req.body?.username,account
  if(action==='requestReset'||action==='confirmReset'){
    const query=(q,args=[])=>sql.unsafe(q,args)
    await (resetsReady??=initResets(query).catch(e=>{resetsReady=null;throw e}))
    const [code,out]=action==='requestReset'
      ?await requestPasswordReset(query,req.body?.username)
      :await confirmPasswordReset(query,req.body?.token,req.body?.password)
    return res.status(code).json(out)
  }
  if(action==='requestDeletion'){
    const player=await session(req)
    if(!player)return fail(401,'Sign in again to request deletion.')
    if(req.body.confirm!=='DELETE')return fail(400,'Type DELETE to confirm.')
    await sql.begin(async tx=>{
      await initProfile((s,args=[])=>tx.unsafe(s,args))
      await tx`update slotzo_private.player_details set public_key=null where account=${player.account}`
      await tx`insert into slotzo_private.deletion_requests(account) values(${player.account}) on conflict do nothing`
    })
    return res.json({requested:true})
  }
  if(action==='logout'){
    await sql`delete from slotzo_private.sessions where token=${digest(req.cookies?.[cookie]||'')}`
    setSession(res,true)
    return res.json({})
  }
  if(!['google','mobileCode','mobileGoogle'].includes(action) && (!['signup','login'].includes(action)||typeof username!=='string'||!/^[a-z0-9_]{3,24}$/.test(username)||typeof password!=='string'||password.length<8||password.length>100))return fail(400,'Check your username and password.')
  const ip=digest(clientIp(req))
  const [rate]=await sql`insert into slotzo_private.attempts as a values(${ip},1,now()+interval '10 minutes') on conflict(ip) do update set hits=case when a.until_at<now() then 1 else a.hits+1 end,until_at=case when a.until_at<now() then now()+interval '10 minutes' else a.until_at end returning hits`
  if(rate.hits>20)return fail(429,'Too many attempts. Try again in 10 minutes.')
  const signup=action==='signup'
  if(action==='mobileCode'||action==='mobileGoogle'){
    await sql`create table if not exists slotzo_private.mobile_codes (code text primary key, challenge text not null, account uuid not null, expires timestamptz not null)`
    await sql`alter table slotzo_private.mobile_codes enable row level security`
  }
  const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
  if(action==='mobileCode'){
    const {code,verifier}=req.body
    if(!valid(code)||!valid(verifier))return fail(400,'Invalid sign-in.')
    const [match]=await sql`delete from slotzo_private.mobile_codes where code=${digest(code)} and challenge=${digest(verifier)} and expires>now() returning account`
    if(!match)return fail(401,'Sign-in expired. Please try again.')
    account=match.account
    username='google-'+account.slice(0,12)
  }else if(action==='google'||action==='mobileGoogle'){
    const audience=process.env.GOOGLE_CLIENT_ID
    if(!audience)return fail(503,'Google sign-in is unavailable.')
    if(typeof credential!=='string'||credential.length>8192)return fail(400,'Invalid Google credential.')
    let identity
    try{
      const ticket=await googleClient.verifyIdToken({idToken:credential,audience})
      identity=ticket.getPayload()
    }catch{return fail(401,'Google sign-in failed. Please try again.')}
    if(!identity?.sub || !identity.email_verified)return fail(401,'Use a verified Google account.')
    const challenge=req.body.challenge
    if(action==='mobileGoogle'&&(!valid(challenge)||identity.nonce!==challenge))return fail(401,'Invalid sign-in request.')
    const [player]=await sql`insert into slotzo_private.google_accounts(subject) values(${identity.sub}) on conflict(subject) do update set subject=excluded.subject returning id`
    account=player.id
    await rememberGoogle((q,args=[])=>sql.unsafe(q,args),account,identity)
    if(action==='mobileGoogle'){
      if((await accountInfo({account},true)).ownerOnly)return fail(403,ownerNotice)
      const code=randomBytes(32).toString('hex')
      await sql`delete from slotzo_private.mobile_codes where expires<=now()`
      await sql`insert into slotzo_private.mobile_codes values(${digest(code)},${challenge},${account},now()+interval '2 minutes')`
      return res.json({code})
    }
    username='google-'+account.slice(0,12)
  }else{
  const key=signup?process.env.SUPABASE_SERVICE_ROLE_KEY:process.env.SUPABASE_ANON_KEY
  // A reserved non-deliverable alias lets Supabase Auth manage username passwords.
  const response=await fetch(process.env.SUPABASE_URL+'/auth/v1/'+(signup?'admin/users':'token?grant_type=password'),{
    method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({email:username+'@accounts.slotzo.invalid',password,...(signup?{email_confirm:true}:{})})
  })
  const data=await response.json()
  if(!response.ok){
    if(response.status===429)return fail(429,'Please wait before trying again.')
    if(response.status>=500||response.status===401)throw Error()
    return fail(400,signup?'Try a different username or a stronger password.':'Incorrect username or password.')
  }
  account=signup?data.id:data.user.id
  }
  if(!account)throw Error()
  const app=playerApp(req,false)
  const info=await accountInfo({account,username},app)
  if(info.ownerOnly)return fail(403,ownerNotice)
  const token=setSession(res,false,app)
  await sql.begin(async tx=>{
    await tx`delete from slotzo_private.sessions where expires<now() or token=${digest(req.cookies?.[cookie]||'')}`
    await tx`insert into slotzo_private.sessions values(${token},${account},${username},now()+interval '7 days')`
  })
  return res.json(info)
 }catch{return fail(503,'Sign-in service unavailable. Please try again shortly.')}
}
