import {database,session,cookie,digest,setSession} from '../lib/session.js'
import {OAuth2Client} from 'google-auth-library'
import {init} from '../lib/bookings.js'
import {sameOrigin,clientIp} from '../lib/security.js'
const googleClient=new OAuth2Client()
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=(code,error)=>res.status(code).json({error})
 try{
  if(req.method==='GET')return res.json(await session(req)||{googleClientId:process.env.GOOGLE_CLIENT_ID})
  if(req.method!=='POST'||req.headers['x-slotzo']!=='1'||!sameOrigin(req))return fail(403,'Invalid request origin.')
  const sql=await database()
  const {action,password,credential}=req.body||{}
  let username=req.body?.username,account
  if(action==='requestDeletion'){
    const player=await session(req)
    if(!player)return fail(401,'Sign in again to request deletion.')
    if(req.body.confirm!=='DELETE')return fail(400,'Type DELETE to confirm.')
    await sql.begin(async tx=>{
      await tx`create table if not exists slotzo_private.deletion_requests(account uuid primary key, requested_at timestamptz not null default now())`
      await tx`alter table slotzo_private.deletion_requests enable row level security`
      await tx`insert into slotzo_private.deletion_requests(account) values(${player.account}) on conflict do nothing`
    })
    return res.json({requested:true})
  }
  if(action==='logout'){
    await sql`delete from slotzo_private.sessions where token=${digest(req.cookies?.[cookie]||'')}`
    setSession(res,true)
    return res.json({})
  }
  if(action!=='google' && (!['signup','login'].includes(action)||typeof username!=='string'||!/^[a-z0-9_]{3,24}$/.test(username)||typeof password!=='string'||password.length<8||password.length>100))return fail(400,'Check your username and password.')
  const ip=digest(clientIp(req))
  const [rate]=await sql`insert into slotzo_private.attempts as a values(${ip},1,now()+interval '10 minutes') on conflict(ip) do update set hits=case when a.until_at<now() then 1 else a.hits+1 end,until_at=case when a.until_at<now() then now()+interval '10 minutes' else a.until_at end returning hits`
  if(rate.hits>20)return fail(429,'Too many attempts. Try again in 10 minutes.')
  const signup=action==='signup'
  if(action==='google'){
    const audience=process.env.GOOGLE_CLIENT_ID
    if(!audience)return fail(503,'Google sign-in is unavailable.')
    if(typeof credential!=='string'||credential.length>8192)return fail(400,'Invalid Google credential.')
    let identity
    try{
      const ticket=await googleClient.verifyIdToken({idToken:credential,audience})
      identity=ticket.getPayload()
    }catch{return fail(401,'Google sign-in failed. Please try again.')}
    if(!identity?.sub || !identity.email_verified)return fail(401,'Use a verified Google account.')
    const [player]=await sql`insert into slotzo_private.google_accounts(subject) values(${identity.sub}) on conflict(subject) do update set subject=excluded.subject returning id`
    account=player.id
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
  const token=setSession(res)
  await init((q,args=[])=>sql.unsafe(q,args))
  await sql.begin(async tx=>{
    await tx`delete from slotzo_private.sessions where expires<now() or token=${digest(req.cookies?.[cookie]||'')}`
    await tx`insert into slotzo_private.sessions values(${token},${account},${username},now()+interval '7 days')`
    const previous=req.cookies?.['__Host-slotzo']
    if(signup && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(previous)){
      await tx`update slotzo_private.bookings set owner=${account} where owner=${previous} and not exists(select 1 from auth.users where id=${previous}) and not exists(select 1 from slotzo_private.google_accounts where id=${previous})`
    }
  })
  return res.json({account,username})
 }catch{return fail(503,'Sign-in service unavailable. Please try again shortly.')}
}
