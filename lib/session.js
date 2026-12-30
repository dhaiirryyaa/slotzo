import {installed} from './schema.js'
import postgres from 'postgres'
import {createHash,randomBytes} from 'node:crypto'
let client,ready
export const cookie='__Host-slotzo-session'
export const digest=value=>createHash('sha256').update(value).digest('hex')
export async function database(){
  client??=postgres(process.env.POSTGRES_URL||process.env.DATABASE_URL,{prepare:false,max_pipeline:1,max:2,idle_timeout:15,connect_timeout:6,ssl:'require',onnotice:()=>{}})
  ready??=(async()=>{
    if(await installed(q=>client.unsafe(q),['google_accounts','sessions','attempts']))return
    await client`create schema if not exists slotzo_private`
    await client`create table if not exists slotzo_private.google_accounts (subject text primary key, id uuid unique not null default gen_random_uuid())`
    await client`alter table slotzo_private.google_accounts enable row level security`
    await client`create table if not exists slotzo_private.sessions (token text primary key, account uuid not null, username text not null, expires timestamptz not null)`
    await client`alter table slotzo_private.sessions enable row level security`
    await client`create table if not exists slotzo_private.attempts (ip text primary key, hits int, until_at timestamptz)`
    await client`alter table slotzo_private.attempts enable row level security`
  })().catch(e=>{ready=null;throw e})
  await ready
  return client
}
export async function session(req){
  const token=req.cookies?.[cookie]
  if(!token)return null
  const sql=await database()
  return (await sql`select account,username from slotzo_private.sessions where token=${digest(token)} and expires>now()`)[0]
}
export function setSession(res,clear=false,app=false){
  const token=clear?'':(app?'app-':'')+randomBytes(32).toString('hex')
  res.setHeader('Set-Cookie',cookie+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(clear?0:604800))
  return digest(token)
}
