export async function initVenues(query){
  await query(`CREATE TABLE IF NOT EXISTS slotzo_private.venues(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL,
    name text NOT NULL,sport text NOT NULL,area text NOT NULL,address text NOT NULL,
    price integer NOT NULL,hours text NOT NULL,phone text NOT NULL,
    published boolean NOT NULL,updated timestamptz DEFAULT now())`)
  await query('ALTER TABLE slotzo_private.venues ENABLE ROW LEVEL SECURITY')
  await query('CREATE INDEX IF NOT EXISTS venues_by_owner ON slotzo_private.venues(owner)')
}
export async function venues(query,owner,method,input={}){
  const fields='id,name,sport,area,address,price,hours,phone,published'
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
  const result=id?await query(`UPDATE slotzo_private.venues SET name=$2,sport=$3,area=$4,address=$5,price=$6,hours=$7,phone=$8,published=$9,updated=now()
      WHERE owner=$1 AND id=$10 RETURNING id`,[...args,id]):
    await query(`INSERT INTO slotzo_private.venues(owner,name,sport,area,address,price,hours,phone,published)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,args)
  return result.length?[200,result[0]]:[404,{}]
}
