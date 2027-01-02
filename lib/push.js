import {GoogleAuth} from 'google-auth-library'
let ready,auth
export async function register(sql,token,session){
  if(!/^[\w:-]{50,4096}$/.test(token))return false
  await (ready??=sql.begin(async tx=>{
    await tx`create table if not exists slotzo_private.push_devices(
      token text primary key, session_key text references slotzo_private.sessions(token) on delete cascade,
      refreshed timestamptz default now())`
    await tx`alter table slotzo_private.push_devices enable row level security`
  }).catch(e=>{ready=null;throw e}))
  await sql`insert into slotzo_private.push_devices(token,session_key) values(${token},${session})
    on conflict(token) do update set session_key=excluded.session_key,refreshed=now()`
  return true
}
// Wake the app only. The authenticated device fetches its own current inbox.
export async function wake(sql,accounts){
  if(!process.env.SLOTZO_FCM_JSON||!accounts.size)return
  const credentials=JSON.parse(process.env.SLOTZO_FCM_JSON)
  const devices=await sql`select d.token from slotzo_private.push_devices d
    join slotzo_private.sessions s on s.token=d.session_key
    where s.expires>now() and s.account in ${sql([...accounts])}`
  if(!devices.length)return
  auth??=new GoogleAuth({credentials,scopes:['https://www.googleapis.com/auth/firebase.messaging']})
  const access=await auth.getAccessToken()
  for(let i=0;i<devices.length;i+=10)await Promise.all(devices.slice(i,i+10).map(async({token})=>{
    const res=await fetch('https://fcm.googleapis.com/v1/projects/'+credentials.project_id+'/messages:send',{
      method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
      body:JSON.stringify({message:{token,data:{sync:'inbox'},android:{priority:'HIGH',ttl:'3600s',collapse_key:'community'}}}),
      signal:AbortSignal.timeout(5000)
    })
    if(!res.ok){
      const body=await res.json()
      if(body.error?.details?.some(d=>d.errorCode==='UNREGISTERED'))
        await sql`delete from slotzo_private.push_devices where token=${token}`
      else console.warn('Push delivery failed',res.status)
    }
  }))
}

export async function updates(q,account,start){
  const [row]=await q(`select floor(extract(epoch from now())*1000)::double precision as cursor,
    coalesce((select json_agg(n) from (select id,message from slotzo_private.inbox
      where recipient=$1 and created>=greatest(to_timestamp($2/1000.0),now()-interval '24 hours')
      and created<date_trunc('milliseconds',now()) order by created desc limit 10)n),'[]') as messages,
    exists(select 1 from slotzo_private.calendar where player=$1 and day>=(now() at time zone 'Asia/Kolkata')::date) as booked`,[account,start])
  return row
}
