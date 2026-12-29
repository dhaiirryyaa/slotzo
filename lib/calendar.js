import {installed} from './schema.js'
export async function initCalendar(q){
  if(!await installed(q,['cancellations'])){
    await q(`CREATE TABLE IF NOT EXISTS slotzo_private.cancellations(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),venue uuid NOT NULL,player uuid NOT NULL,
      guest text,day date NOT NULL,hour smallint NOT NULL,amount integer NOT NULL,
      cancelled_at timestamptz NOT NULL DEFAULT now())`)
    await q('ALTER TABLE slotzo_private.cancellations ENABLE ROW LEVEL SECURITY')
    await q('CREATE INDEX IF NOT EXISTS cancellations_player ON slotzo_private.cancellations(player,day)')
  }
  if(await installed(q,['calendar'],['calendar.payment_link','calendar.paid','calendar.booking_id','cancellations.booking_id']))return
  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.calendar(
    venue uuid REFERENCES slotzo_private.venues(id), day date, hour smallint CHECK(hour BETWEEN 0 AND 23),
    player uuid, guest text, amount integer, PRIMARY KEY(venue,day,hour))`)
  await q('ALTER TABLE slotzo_private.calendar ENABLE ROW LEVEL SECURITY')
  await q('CREATE INDEX IF NOT EXISTS calendar_player ON slotzo_private.calendar(player,day)')
  await q(`ALTER TABLE slotzo_private.calendar ADD COLUMN IF NOT EXISTS payment_link text,
    ADD COLUMN IF NOT EXISTS paid boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS booking_id uuid`)
  await q('ALTER TABLE slotzo_private.cancellations ADD COLUMN IF NOT EXISTS booking_id uuid')
  await q('UPDATE slotzo_private.calendar SET booking_id=gen_random_uuid() WHERE player IS NOT NULL AND booking_id IS NULL')
}
export async function calendar(q,user,method,{venue,day,hour,action,view,price,endHour}){
  const account=user.account
  if(method==='GET' && ['mine','owner','history','pastOwner'].includes(view)){
    const own=view==='owner'||view==='pastOwner',past=view==='history'||view==='pastOwner'
    return [200,await q(`SELECT c.venue,v.name,c.day::text,c.hour,c.amount,c.guest,c.paid,c.payment_link IS NOT NULL AS pending,
      CASE WHEN c.paid THEN c.payment_link END AS receipt,NULL::text AS cancelled,c.booking_id AS reference
      FROM slotzo_private.calendar c JOIN slotzo_private.venues v ON c.venue=v.id
      WHERE ${own?'v.owner':'c.player'}=$1 AND player IS NOT NULL
      AND c.day+make_time(c.hour,0,0) ${past?'<=':'>'} now() AT TIME ZONE 'Asia/Kolkata'
      ${past?`UNION ALL SELECT c.venue,v.name,c.day::text,c.hour,c.amount,c.guest,false,false,NULL,
        to_char(c.cancelled_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD HH24:MI'),c.booking_id
        FROM slotzo_private.cancellations c JOIN slotzo_private.venues v ON v.id=c.venue
        WHERE ${own?'v.owner':'c.player'}=$1`:''}
      ORDER BY 3 ${past?'DESC':'ASC'},4`,[account])]
  }
  if(typeof venue!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(venue)||
    typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||
    new Date(day).toISOString().slice(0,10)!==day)return [400,{}]
  if(method==='GET'){
    const [v]=await q('SELECT owner,published FROM slotzo_private.venues WHERE id=$1',[venue])
    if(!v||(!v.published&&v.owner!==account))return [404,{}]
    return [200,await q(`SELECT hour,player IS NOT NULL AS booked,player=$3 AS mine,
      CASE WHEN $4 OR player=$3 THEN guest END AS guest
      FROM slotzo_private.calendar WHERE venue=$1 AND day=$2 ORDER BY hour`,[venue,day,account,v.owner===account])]
  }
  if(!Number.isInteger(hour)||hour<0||hour>23)return [400,{}]
  const start=Date.parse(day+'T'+String(hour).padStart(2,'0')+':00:00+05:30')
  if(start<=Date.now()||start>Date.now()+366*86400000)return [400,{}]
  const args=[venue,day,hour,account]
  const key='c.venue=$1 AND c.day=$2 AND c.hour=$3'
  let rows
  if(action==='range'&&Number.isInteger(endHour)&&endHour>hour&&endHour<=24){
    rows=await q(`INSERT INTO slotzo_private.calendar(venue,day,hour)
      SELECT id,$2,h FROM slotzo_private.venues CROSS JOIN generate_series($3::int,$5::int-1) h
      WHERE id=$1 AND owner=$4 ON CONFLICT DO NOTHING RETURNING hour`,[...args,endHour])
    return rows.length?[200,{opened:rows.length}]:[409,{}]
  }
  if(action==='open')rows=await q(`INSERT INTO slotzo_private.calendar(venue,day,hour)
    SELECT id,$2,$3 FROM slotzo_private.venues WHERE id=$1 AND owner=$4 ON CONFLICT DO NOTHING RETURNING hour`,args)
  else if(action==='close')rows=await q(`DELETE FROM slotzo_private.calendar c USING slotzo_private.venues v
    WHERE ${key} AND v.id=c.venue AND v.owner=$4 AND c.player IS NULL RETURNING c.hour`,args)
  else if(action==='book'&&Number.isInteger(price))rows=await q(`UPDATE slotzo_private.calendar c SET player=$4,guest=$5,amount=v.price,booking_id=gen_random_uuid()
    FROM slotzo_private.venues v WHERE ${key} AND c.player IS NULL AND v.id=c.venue AND v.published AND v.owner<>$4 AND v.price=$6 RETURNING c.hour,c.booking_id AS reference,c.amount,v.name`,[...args,user.username,price])
  else if(action==='cancel')rows=await q(`WITH original AS (
    SELECT * FROM slotzo_private.calendar c WHERE ${key} AND player=$4 AND payment_link IS NULL AND NOT paid FOR UPDATE
  ), released AS (
    UPDATE slotzo_private.calendar c SET player=NULL,booking_id=NULL,guest=NULL,amount=NULL
    FROM original o WHERE ${key} AND c.player=o.player
    RETURNING o.venue,o.player,o.guest,o.day,o.hour,o.amount,o.booking_id
  ) INSERT INTO slotzo_private.cancellations(venue,player,guest,day,hour,amount,booking_id) SELECT * FROM released RETURNING id`,args)
  else return [400,{}]
  return rows.length?[200,action==='book'?rows[0]:{}]:[409,{}]
}
