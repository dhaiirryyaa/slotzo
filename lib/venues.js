import {installed} from './schema.js'
import {randomUUID} from 'node:crypto'
import sharp from 'sharp'

async function preparePhotos(query,owner,id,photos){
  if(!Array.isArray(photos)||photos.length>6)throw Error()
  const [venue]=id?await query('SELECT photos FROM slotzo_private.venues WHERE id=$1 AND owner=$2',[id,owner]):[]
  if(id&&!venue)throw Error()
  const result=[]
  for(const value of photos){
    if(typeof value!=='string'||value.length>480000)throw Error()
    const existing=venue?.photos.find(p=>p.id===value)
    if(existing){result.push(existing);continue}
    if(!value.startsWith('data:image/jpeg;base64,'))throw Error()
    const image=sharp(Buffer.from(value.slice(23),'base64'),{limitInputPixels:4000000})
    if((await image.metadata()).format!=='jpeg')throw Error()
    const buffer=await image.rotate().resize(1400,1400,{fit:'inside',withoutEnlargement:true}).jpeg({quality:82}).toBuffer()
    result.push({id:randomUUID(),data:buffer.toString('base64')})
  }
  return JSON.stringify(result)
}
export async function readPhoto(query,account,venue,photo){
  if(![venue,photo].every(x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x)))return null
  const [row]=await query(`SELECT p->>'data' AS data FROM slotzo_private.venues v,
    jsonb_array_elements(v.photos) p WHERE v.id=$1 AND (v.published OR v.owner=$2) AND p->>'id'=$3`,[venue,account,photo])
  return row?Buffer.from(row.data,'base64'):null
}
export async function initVenues(query){
  if(await installed(query,['venues'],['venues.info','venues.photos'])&&(await query("SELECT pg_catalog.to_regclass('slotzo_private.unique_court_name') AS idx"))[0].idx)return
  await query(`CREATE TABLE IF NOT EXISTS slotzo_private.venues(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL,
    name text NOT NULL,sport text NOT NULL,area text NOT NULL,address text NOT NULL,
    price integer NOT NULL,hours text NOT NULL,phone text NOT NULL,
    published boolean NOT NULL,updated timestamptz DEFAULT now())`)
  await query('ALTER TABLE slotzo_private.venues ENABLE ROW LEVEL SECURITY')
  await query("ALTER TABLE slotzo_private.venues ADD COLUMN IF NOT EXISTS photos jsonb NOT NULL DEFAULT '[]'")
  await query("ALTER TABLE slotzo_private.venues ADD COLUMN IF NOT EXISTS info jsonb NOT NULL DEFAULT '{}'")
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS unique_court_name ON slotzo_private.venues
    (owner,lower(trim(name)),lower(trim(address)),lower(trim(sport)),lower(trim(info->>'court')))
    WHERE info->>'court'<>''`)
  await query('CREATE INDEX IF NOT EXISTS venues_by_owner ON slotzo_private.venues(owner)')
}
export async function venues(query,owner,method,input={}){
  const fields=`CASE WHEN info->>'court' <> '' THEN md5(jsonb_build_array(owner,lower(trim(name)),lower(trim(address)),lower(trim(sport)))::text) END AS court_group,info,id,name,sport,area,address,price,hours,phone,published,
    ARRAY(SELECT p->>'id' FROM jsonb_array_elements(photos) p) AS photos`
  if(method==='GET'){
    return [200,await query('SELECT '+fields+' FROM slotzo_private.venues WHERE '+
      (owner?'owner=$1':'published=true')+' ORDER BY updated DESC',owner?[owner]:[])]
  }
  const {id,name,sport,area,address,price,hours,phone,published}=input
  const valid=s=>typeof s==='string'&&s.trim().length>0&&s.length<=120&&!/[<>\x00-\x1f]/.test(s)
  if(!owner||![name,sport,area,address,hours].every(valid)||typeof phone!=='string'||!/^\d{10}$/.test(phone)||
     !Number.isInteger(price)||price<1||price>100000||typeof published!=='boolean'||
     (id!==undefined&&(typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))))return [400,{}]
  const args=[owner,name,sport,area,address,price,hours,phone,published]
  const info={}
  for(const key of ['rules','facilities','policy','setting','capacity','lat','lng']){
    if(!input[key])continue
    if(typeof input[key]!=='string'||input[key].length>400)return [400,{}]
    info[key]=input[key]
  }
  if(info.capacity&&!/^[1-9]\d{0,3}$/.test(info.capacity))return [400,{}]
  if(info.setting&&!['Indoor','Outdoor','Both'].includes(info.setting))return [400,{}]
  for(const k of ['lat','lng'])if(info[k]&&(!Number.isFinite(+info[k])||Math.abs(+info[k])>(k==='lat'?90:180)))return [400,{}]
  if('court' in input || 'packages' in input){
    const {court='',packages=[]}=input
    if((court!==''&&!valid(court))||!Array.isArray(packages)||packages.length>12||
      packages.some(p=>!valid(p?.name)||!Number.isInteger(p.price)||p.price<1||p.price>100000)||
      new Set(packages.map(p=>p.name.trim().toLowerCase())).size!==packages.length)return [400,{error:'Use unique package names and whole rupee prices.'}]
    info.court=court.trim()
    info.packages=packages.map(p=>({name:p.name.trim(),price:p.price}))
    if(packages.length)args[5]=Math.min(...packages.map(p=>p.price))
  }
  const details=JSON.stringify(info)
  let photos=null
  if(input.photos!==undefined){
    try{photos=await preparePhotos(query,owner,id,input.photos)}catch{return [400,{error:'Invalid photo or outdated listing. Refresh and retry.'}]}
  }
  const result=id?await query(`UPDATE slotzo_private.venues SET info=(CASE WHEN $13 THEN info-'capacity'-'facilities'-'rules'-'setting'-'policy'-'lat'-'lng' ELSE info END)||$12::text::jsonb,name=$2,sport=$3,area=$4,address=$5,price=$6,hours=$7,phone=$8,published=$9,updated=now(),photos=coalesce($11::text::jsonb,photos)
      WHERE owner=$1 AND id=$10 RETURNING id`,[...args,id,photos,details,'capacity' in input]):
    await query(`INSERT INTO slotzo_private.venues(owner,name,sport,area,address,price,hours,phone,published,photos,info)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::text::jsonb,$11::text::jsonb) RETURNING id`,[...args,photos||'[]',details||'{}'])
  return result.length?[200,result[0]]:[404,{}]
}
