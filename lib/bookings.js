import {installed} from './schema.js'
const costs=[600,1200,900,600,550,250,700,300,350,400,499,700,800,400]
const slots=['07:00','09:00','15:00','17:00','19:00','21:00']
export async function init(query){
  if(await installed(query,['bookings']))return
  await query('CREATE SCHEMA IF NOT EXISTS slotzo_private')
  await query(`CREATE TABLE IF NOT EXISTS slotzo_private.bookings (
    venue smallint NOT NULL, d date NOT NULL, t text NOT NULL,
    owner uuid NOT NULL, total numeric(10,2) NOT NULL,
    created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(venue,d,t))`)
  await query('ALTER TABLE slotzo_private.bookings ENABLE ROW LEVEL SECURITY')
  await query('CREATE INDEX IF NOT EXISTS slotzo_owner ON slotzo_private.bookings(owner,created)')
}
export async function run(query,owner,method,{id,d,t,offer}){
  if(method==='GET' && id===undefined){
    return [200,await query('SELECT venue AS id,d::text,t,total::float8 AS total FROM slotzo_private.bookings WHERE owner=$1 ORDER BY created DESC',[owner])]
  }
  const date=new Date(d+'T00:00:00Z')
  if(!Number.isInteger(id)||!costs[id]||typeof d!=='string'||!/^\d{4}-\d\d-\d\d$/.test(d)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==d)return [400,{}]
  if(method==='GET')return [200,(await query('SELECT t FROM slotzo_private.bookings WHERE venue=$1 AND d=$2',[id,d])).map(x=>x.t)]
  if(!slots.includes(t)||Date.parse(d+'T'+t+':00+05:30')<=Date.now())return [400,{}]
  if(method==='DELETE'){
    const deleted=await query('DELETE FROM slotzo_private.bookings WHERE venue=$1 AND d=$2 AND t=$3 AND owner=$4 RETURNING venue',[id,d,t,owner])
    return [deleted.length?200:404,{}]
  }
  if(method!=='POST')return [405,{}]
  if(+date>Date.now()+366*86400000)return [400,{}]
  const result=await query('INSERT INTO slotzo_private.bookings(venue,d,t,owner,total) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING venue',[id,d,t,owner,costs[id]*(offer===true?0.8:1)])
  return [result.length?201:409,{}]
}
