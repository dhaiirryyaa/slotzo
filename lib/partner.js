import {horizon} from './horizon.js'
// A saved listing (draft or published) establishes ownership across devices.
export async function isPartner(query, account) {
  const [row] = await query(
    'SELECT EXISTS(SELECT 1 FROM slotzo_private.venues WHERE owner=$1) AS partner',
    [account]
  )
  return row.partner
}

export async function partnerStats(query, account) {
  const slots=await horizon(query,account)
  const rows=await query(`
    WITH clock AS (SELECT now() AT TIME ZONE 'Asia/Kolkata' AS local_now),
    owned AS (SELECT id,concat_ws(' · ',name,nullif(info->>'court','')) AS name,published FROM slotzo_private.venues WHERE owner=$1),
    slots AS (
      SELECT c.venue,c.player,c.amount,c.paid,c.block_reason,
        c.day+make_time(c.hour,0,0)>clock.local_now AS upcoming
      FROM slotzo_private.calendar c JOIN owned v ON v.id=c.venue CROSS JOIN clock
    )
    SELECT v.id,v.name,v.published,
      count(s.player)::int AS bookings,
      count(s.player) FILTER (WHERE s.upcoming)::int AS upcoming,
      coalesce(sum(s.amount) FILTER (WHERE s.paid AND s.player IS NOT NULL),0)::text AS collected,
      (SELECT count(*)::int FROM slotzo_private.cancellations x WHERE x.venue=v.id) AS cancelled
    FROM owned v LEFT JOIN slots s ON s.venue=v.id
    GROUP BY v.id,v.name,v.published ORDER BY v.name,v.id`,[account])
  return rows.map(v=>({...v,available:slots.get(v.id)?.available??0}))
}
