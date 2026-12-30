import {requestHours} from '../public/hours.js'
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
  if(!await installed(q,['slot_requests'])){
    await q(`CREATE TABLE IF NOT EXISTS slotzo_private.slot_requests(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),venue uuid REFERENCES slotzo_private.venues(id),
      day date NOT NULL,hour int NOT NULL,player uuid NOT NULL,guest text,amount int NOT NULL,
      status text NOT NULL DEFAULT 'pending',unique(venue,day,hour,player))`)
    await q('ALTER TABLE slotzo_private.slot_requests ENABLE ROW LEVEL SECURITY')
    await q('CREATE INDEX IF NOT EXISTS requests_player ON slotzo_private.slot_requests(player,day)')
  }
  if(await installed(q,['calendar'],['calendar.block_reason','calendar.payment_link','calendar.paid','calendar.booking_id','cancellations.booking_id','calendar.selection','cancellations.selection']))return
  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.calendar(
    venue uuid REFERENCES slotzo_private.venues(id), day date, hour smallint CHECK(hour BETWEEN 0 AND 23),
    player uuid, guest text, amount integer, PRIMARY KEY(venue,day,hour))`)
  await q('ALTER TABLE slotzo_private.calendar ENABLE ROW LEVEL SECURITY')
  await q('CREATE INDEX IF NOT EXISTS calendar_player ON slotzo_private.calendar(player,day)')
  await q(`ALTER TABLE slotzo_private.calendar ADD COLUMN IF NOT EXISTS payment_link text,
    ADD COLUMN IF NOT EXISTS paid boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS block_reason text, ADD COLUMN IF NOT EXISTS selection text, ADD COLUMN IF NOT EXISTS booking_id uuid`)
  await q('ALTER TABLE slotzo_private.cancellations ADD COLUMN IF NOT EXISTS selection text, ADD COLUMN IF NOT EXISTS booking_id uuid')
  await q('UPDATE slotzo_private.calendar SET booking_id=gen_random_uuid() WHERE player IS NOT NULL AND booking_id IS NULL')
}
export async function calendar(q,user,method,{venue,day,hour,action,view,price,packageName=null,court=null,endHour,requestId,reason}){
  const account=user.account
  if(method==='GET' && ['mine','owner','history','pastOwner'].includes(view)){
    const own=view==='owner'||view==='pastOwner',past=view==='history'||view==='pastOwner'
    return [200,await q(`SELECT c.venue,concat_ws(' · ',v.name,c.selection) AS name,c.day::text,c.hour,c.amount,c.guest,c.paid,c.payment_link IS NOT NULL AS pending,
      CASE WHEN c.paid THEN c.payment_link END AS receipt,NULL::text AS cancelled,c.booking_id AS reference,NULL::uuid AS request_id,NULL::text AS request_status,v.phone,v.address
      FROM slotzo_private.calendar c JOIN slotzo_private.venues v ON c.venue=v.id
      WHERE ${own?'v.owner':'c.player'}=$1 AND player IS NOT NULL
      AND c.day+make_time(c.hour,0,0) ${past?'<=':'>'} now() AT TIME ZONE 'Asia/Kolkata'
      ${past?`UNION ALL SELECT c.venue,concat_ws(' · ',v.name,c.selection) AS name,c.day::text,c.hour,c.amount,c.guest,false,false,NULL,
        to_char(c.cancelled_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD HH24:MI'),c.booking_id,NULL,NULL,v.phone,v.address
        FROM slotzo_private.cancellations c JOIN slotzo_private.venues v ON v.id=c.venue
        WHERE ${own?'v.owner':'c.player'}=$1`:`UNION ALL SELECT r.venue,v.name,r.day::text,r.hour,r.amount,r.guest,false,false,NULL,NULL,NULL,r.id,
        CASE WHEN r.status='declined' OR NOT v.published OR r.amount<>v.price OR c.player IS NOT NULL THEN 'declined' ELSE 'pending' END,v.phone,v.address
        FROM slotzo_private.slot_requests r JOIN slotzo_private.venues v ON v.id=r.venue
        LEFT JOIN slotzo_private.calendar c USING(venue,day,hour)
        WHERE ${own?'v.owner':'r.player'}=$1 AND r.day+make_time(r.hour,0,0)>now() AT TIME ZONE 'Asia/Kolkata'
        AND (c.player IS DISTINCT FROM r.player) AND (r.status='pending' OR r.status='declined')
        ${own?"AND r.status='pending' AND c.player IS NULL AND v.published AND v.price=r.amount":''}`}
      ORDER BY 3 ${past?'DESC':'ASC'},4`,[account])]
  }
  if(typeof venue!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(venue)||
    typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||
    new Date(day).toISOString().slice(0,10)!==day)return [400,{}]
  if(method==='GET'){
    const [v]=await q('SELECT owner,published FROM slotzo_private.venues WHERE id=$1',[venue])
    if(!v||(!v.published&&v.owner!==account))return [404,{}]
    if(view==='desk'){
      if(v.owner!==account)return [403,{}]
      return [200,await q(`SELECT hour,CASE WHEN player IS NOT NULL THEN 'Booked' WHEN block_reason IS NOT NULL THEN 'Blocked' ELSE 'Open' END AS state,
        coalesce(block_reason,selection) AS reason,booking_id AS reference,amount,paid,NULL::text AS guest
        FROM slotzo_private.calendar WHERE venue=$1 AND day=$2
        UNION ALL SELECT r.hour,'Pending',NULL,r.id,r.amount,false,NULL FROM slotzo_private.slot_requests r
        JOIN slotzo_private.venues v ON v.id=r.venue LEFT JOIN slotzo_private.calendar c USING(venue,day,hour)
        WHERE r.venue=$1 AND r.day=$2 AND r.status='pending' AND v.price=r.amount AND v.published
        AND c.player IS NULL AND c.block_reason IS NULL AND r.day+make_time(r.hour,0,0)>now() AT TIME ZONE 'Asia/Kolkata'
        UNION ALL SELECT hour,'Cancelled',selection,booking_id,amount,false,NULL FROM slotzo_private.cancellations
        WHERE venue=$1 AND day=$2 ORDER BY 1,2`,[venue,day])]
    }
    return [200,await q(`SELECT hour,(player IS NOT NULL OR block_reason IS NOT NULL) AS booked,player=$3 AS mine,
      CASE WHEN $4 OR player=$3 THEN guest END AS guest,NULL::text AS request_status
      FROM slotzo_private.calendar WHERE venue=$1 AND day=$2
      UNION ALL SELECT r.hour,true,false,NULL,CASE WHEN r.amount=v.price THEN r.status ELSE 'declined' END
      FROM slotzo_private.slot_requests r JOIN slotzo_private.venues v ON v.id=r.venue
      WHERE r.venue=$1 AND r.day=$2 AND r.player=$3 AND r.status IN ('pending','declined')
      AND NOT EXISTS (SELECT FROM slotzo_private.calendar c WHERE c.venue=r.venue AND c.day=r.day AND c.hour=r.hour)
      ORDER BY hour`,[venue,day,account,v.owner===account])]
  }
  if(!Number.isInteger(hour)||hour<0||hour>23)return [400,{}]
  const start=Date.parse(day+'T'+String(hour).padStart(2,'0')+':00:00+05:30')
  if(start<=Date.now()||start>Date.now()+366*86400000)return [400,{}]
  const args=[venue,day,hour,account]
  const key='c.venue=$1 AND c.day=$2 AND c.hour=$3'
  let rows
  if(action==='request'&&Number.isInteger(price)){
    const [v]=await q('SELECT hours FROM slotzo_private.venues WHERE id=$1 AND published AND owner<>$2 AND price=$3 AND coalesce(jsonb_array_length(info->\'packages\'),0)=0 AND coalesce(info->>\'court\',\'\')=\'\'',[venue,account,price])
    if(!v||!requestHours(v.hours,day).includes(hour))return [409,{}]
    rows=await q(`INSERT INTO slotzo_private.slot_requests(venue,day,hour,player,amount,guest)
      SELECT $1,$2,$3::smallint,$4,$5,$6 WHERE NOT EXISTS(SELECT FROM slotzo_private.calendar c WHERE ${key})
      AND (SELECT count(*) FROM slotzo_private.slot_requests WHERE player=$4 AND status='pending' AND day=$2)<5
      ON CONFLICT DO NOTHING RETURNING id`,[...args,price,user.username])
    return rows.length?[200,{requested:true}]:[409,{}]
  }
  if(['approve','decline','withdraw'].includes(action)&&typeof requestId==='string'){
    const params=[...args,requestId]
    if(action==='withdraw')rows=await q(`DELETE FROM slotzo_private.slot_requests c WHERE ${key} AND player=$4 AND id::text=$5 AND status='pending' RETURNING id`,params)
    else if(action==='decline')rows=await q(`UPDATE slotzo_private.slot_requests c SET status='declined' FROM slotzo_private.venues v
      WHERE ${key} AND c.id::text=$5 AND c.status='pending' AND v.id=c.venue AND v.owner=$4 RETURNING c.id`,params)
    else rows=await q(`WITH candidate AS (
      SELECT c.* FROM slotzo_private.slot_requests c JOIN slotzo_private.venues v ON c.venue=v.id
      WHERE ${key} AND c.id::text=$5 AND c.status='pending' AND v.owner=$4 AND v.published AND v.price=c.amount AND coalesce(jsonb_array_length(v.info->'packages'),0)=0 AND coalesce(v.info->>'court','')='' FOR UPDATE OF c
    ), booked AS (
      INSERT INTO slotzo_private.calendar AS cal(venue,day,hour,player,guest,amount,booking_id)
      SELECT venue,day,hour,player,guest,amount,id FROM candidate
      ON CONFLICT(venue,day,hour) DO UPDATE SET player=excluded.player,guest=excluded.guest,
      amount=excluded.amount,booking_id=excluded.booking_id WHERE cal.player IS NULL AND cal.block_reason IS NULL
      RETURNING booking_id
    ) UPDATE slotzo_private.slot_requests r SET status=CASE WHEN r.id=booked.booking_id THEN 'approved' ELSE 'declined' END
      FROM booked WHERE r.venue=$1 AND r.day=$2 AND r.hour=$3 AND r.status='pending' RETURNING r.id`,params)
    return rows.length?[200,{}]:[409,{}]
  }
  if(action==='block'&&['Walk-in','Maintenance','Private event'].includes(reason)&&Number.isInteger(endHour)&&endHour>hour&&endHour<=24){
    rows=await q(`INSERT INTO slotzo_private.calendar AS cal(venue,day,hour,block_reason)
      SELECT id,$2,h,$6 FROM slotzo_private.venues CROSS JOIN generate_series($3::int,$5::int-1) h
      WHERE id=$1 AND owner=$4 ON CONFLICT(venue,day,hour) DO UPDATE SET block_reason=excluded.block_reason
      WHERE cal.player IS NULL AND cal.block_reason IS NULL RETURNING hour`,[...args,endHour,reason])
    if(rows.length)await q(`UPDATE slotzo_private.slot_requests SET status='declined' WHERE venue=$1 AND day=$2
      AND status='pending' AND hour=ANY($3::int[])`,[venue,day,rows.map(r=>r.hour)])
    return rows.length?[200,{opened:rows.length}]:[409,{}]
  }
  if(action==='release'){
    rows=await q(`UPDATE slotzo_private.calendar c SET block_reason=NULL FROM slotzo_private.venues v
      WHERE ${key} AND v.id=c.venue AND v.owner=$4 AND c.player IS NULL AND c.block_reason IS NOT NULL RETURNING c.hour`,args)
    return rows.length?[200,{}]:[409,{}]
  }
  if(action==='range'&&Number.isInteger(endHour)&&endHour>hour&&endHour<=24){
    rows=await q(`INSERT INTO slotzo_private.calendar(venue,day,hour)
      SELECT id,$2,h FROM slotzo_private.venues CROSS JOIN generate_series($3::int,$5::int-1) h
      WHERE id=$1 AND owner=$4 ON CONFLICT DO NOTHING RETURNING hour`,[...args,endHour])
    return rows.length?[200,{opened:rows.length}]:[409,{}]
  }
  if(action==='open')rows=await q(`INSERT INTO slotzo_private.calendar(venue,day,hour)
    SELECT id,$2,$3 FROM slotzo_private.venues WHERE id=$1 AND owner=$4 ON CONFLICT DO NOTHING RETURNING hour`,args)
  else if(action==='close')rows=await q(`DELETE FROM slotzo_private.calendar c USING slotzo_private.venues v
    WHERE ${key} AND v.id=c.venue AND v.owner=$4 AND c.player IS NULL AND c.block_reason IS NULL RETURNING c.hour`,args)
  else if(action==='book'&&Number.isInteger(price)&&[court,packageName].every(x=>x===null||typeof x==='string'&&x.length<=120))rows=await q(`UPDATE slotzo_private.calendar c SET player=$4,guest=$5,amount=$6::int,selection=nullif(concat_ws(' · ',$8::text,$7::text),''),booking_id=gen_random_uuid()
    FROM slotzo_private.venues v WHERE ${key} AND c.player IS NULL AND c.block_reason IS NULL AND v.id=c.venue AND v.published AND v.owner<>$4 AND nullif(v.info->>'court','') IS NOT DISTINCT FROM $8::text
    AND CASE WHEN coalesce(jsonb_array_length(v.info->'packages'),0)>0 THEN
      EXISTS(SELECT FROM jsonb_array_elements(v.info->'packages') p WHERE p->>'name'=$7 AND (p->>'price')::int=$6)
      ELSE $7 IS NULL AND v.price=$6 END RETURNING c.hour,c.booking_id AS reference,NULL::uuid AS request_id,NULL::text AS request_status,v.phone,v.address,c.amount,concat_ws(' · ',v.name,c.selection) AS name`,[...args,user.username,price,packageName,court])
  else if(action==='cancel')rows=await q(`WITH original AS (
    SELECT * FROM slotzo_private.calendar c WHERE ${key} AND player=$4 AND payment_link IS NULL AND NOT paid FOR UPDATE
  ), released AS (
    UPDATE slotzo_private.calendar c SET player=NULL,booking_id=NULL,guest=NULL,amount=NULL,selection=NULL
    FROM original o WHERE ${key} AND c.player=o.player
    RETURNING o.venue,o.player,o.guest,o.day,o.hour,o.amount,o.booking_id,o.selection
  ) INSERT INTO slotzo_private.cancellations(venue,player,guest,day,hour,amount,booking_id,selection) SELECT * FROM released RETURNING id`,args)
  else return [400,{}]
  if(rows.length&&action==='book'){
    await q(`UPDATE slotzo_private.slot_requests SET status=CASE WHEN player=$4 THEN 'approved' ELSE 'declined' END
      WHERE venue=$1 AND day=$2 AND hour=$3 AND status='pending'`,args)
  }
  if(rows.length&&action==='cancel'){
    // A one-off approval is not permission to resell a cancelled hour.
    await q(`DELETE FROM slotzo_private.calendar c USING slotzo_private.cancellations x
      JOIN slotzo_private.slot_requests r ON r.id=x.booking_id
      WHERE x.id=$1 AND (c.venue,c.day,c.hour)=(x.venue,x.day,x.hour) AND c.player IS NULL`,[rows[0].id])
  }
  return rows.length?[200,action==='book'?rows[0]:{}]:[409,{}]
}
