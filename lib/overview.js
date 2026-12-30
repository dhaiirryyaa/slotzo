// Only the platform administrator may query financial totals. All amounts returned in paise.
export async function overview(q, account, period='all'){
  if(!account || account!==process.env.SLOTZO_ADMIN_ID)return [403,{}]
  if(!['all','today','week','month'].includes(period))return [400,{}]
  const [summary]=await q(`SELECT
    (SELECT count(*)::int FROM (
      SELECT id FROM slotzo_private.google_accounts
      UNION SELECT id FROM auth.users WHERE email LIKE '%@accounts.slotzo.invalid' AND deleted_at IS NULL
    ) accounts) AS users,
    (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today`)
  // Group named courts the same way as discovery. Never return owner identifiers.
  const rows=await q(`WITH entries AS (
    SELECT CASE WHEN nullif(v.info->>'court','') IS NULL THEN v.id::text
      ELSE md5(jsonb_build_array(v.owner,lower(trim(v.name)),lower(trim(v.address)),lower(trim(v.sport)))::text) END AS location,
      v.name,v.sport,v.area,v.id,v.published,c.booking_id,c.player,c.paid,c.amount::bigint*100 AS gross,
      s.amount AS share,s.state,s.transfer
    FROM slotzo_private.venues v
    LEFT JOIN slotzo_private.calendar c ON c.venue=v.id AND c.player IS NOT NULL
      AND ($1='all' OR c.day BETWEEN $2::date-(CASE $1 WHEN 'week' THEN 6 WHEN 'month' THEN 29 ELSE 0 END) AND $2::date)
    LEFT JOIN slotzo_private.checkouts x ON x.id=c.booking_id AND x.venue=v.id AND x.status='confirmed' AND x.amount=c.amount
    LEFT JOIN slotzo_private.splits s ON s.checkout=x.id
  ) SELECT min(name) AS name,min(area) AS area,min(sport) AS sport,bool_or(published) AS published,
    count(distinct id)::int AS courts,count(player)::int AS bookings,count(*) FILTER(WHERE paid)::int AS paid,
    coalesce(sum(gross) FILTER(WHERE paid),0)::text AS revenue,
    coalesce(sum(gross-share) FILTER(WHERE paid AND state='processed' AND transfer IS NOT NULL),0)::text AS earned,
    coalesce(sum(gross-share) FILTER(WHERE paid AND state IN ('pending','created','waiting','sending')),0)::text AS pending,
    count(*) FILTER(WHERE paid AND share IS NULL)::int AS unallocated,
    count(*) FILTER(WHERE paid AND share IS NOT NULL AND (state NOT IN ('pending','created','waiting','sending','processed') OR (state='processed' AND transfer IS NULL)))::int AS flagged
    FROM entries GROUP BY location ORDER BY min(name),location`,[period,summary.today])
  for(const row of rows)for(const k of ['revenue','earned','pending'])row[k]=Number(row[k])
  return [200,{...summary,rows,period}]
}
