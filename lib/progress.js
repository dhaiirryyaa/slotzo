// Thresholds are configuration, never supplied by a device.
export const badges = [
  ['first','First game','star','games',1,'verified game','#c1fc40'],
  ['weekend','Weekend warrior','flame','weekends',1,'weekend game','#ffab4e'],
  ['multi','Multi-sport explorer','medal','sports',2,'different sports','#da9aff'],
  ['social','Social player','users','mates',1,'unique playmate','#69bdff'],
  ['ten','10 games','trophy','games',10,'verified games','#ffdb62']
].map(([id,title,icon,metric,goal,unit,color])=>({id,title,icon,metric,goal,unit,color,active:true})).filter(b=>b.active)

export const ranks=['Newcomer','Starter','Regular','Active','Competitor','Advanced','Expert','Elite','Champion','Legend']
export const steps=[0,100,250,500,800,1200,1700,2300,3000,4000]
// Serialized configuration must bind as text. Direct jsonb parameters make postgres.js encode it twice.
const played=`select m.*,r.verified_at,lower(trim(m.sport)) discipline,
  m.day+make_time(m.hour,0,0)+interval '1 hour' completed
  from slotzo_private.matches m join slotzo_private.roster r on r.game=m.id
  where r.account=$1 and r.present`
const peers=`select distinct r.account from played p join slotzo_private.roster r on r.game=p.id
  where r.present and r.account<>$1 and not exists(select from slotzo_private.ignores
  where (viewer=$1 and subject=r.account) or (subject=$1 and viewer=r.account))`

// Called by verification and feedback writes, never by a profile read.
export async function reconcile(q,a){
  await q('select pg_advisory_xact_lock(hashtext($1::text))',[a])
  await q(`with played as (${played}), ordered as (
    select *,date_trunc('week',completed)::date wk,
    row_number() over(partition by discipline order by completed,id) sport_n,
    row_number() over(partition by date_trunc('week',completed) order by completed,id) week_n,
    coalesce(verified_at,completed at time zone 'Asia/Kolkata') stamp from played
  ), awards as (
    select id,'game:'||id token,10 amount,'Verified game' reason,stamp from ordered
    union all select id,'sport:'||discipline,25,'First game in sport',stamp from ordered where sport_n=1
    union all select id,'week:'||wk,20,'Three games in a week',stamp from ordered where week_n=3
    union all select game,'feedback:'||game,5,'Player feedback',min(created)
      from slotzo_private.surveys join ordered on id=game where rater=$1 group by game
  ) insert into slotzo_private.play_awards(account,token,game,amount,reason,stamp)
    select $1,token,id,amount,reason,stamp from awards on conflict do nothing`,[a])
  const [totals]=await q(`with played as (${played}) select count(*)::int games,
    count(distinct discipline)::int sports,count(*) filter(where extract(isodow from day)>=6)::int weekends,
    (select count(*)::int from (${peers}) others) mates from played`,[a])
  const awards=badges.map(b=>({badge:b.id,score:totals[b.metric],goal:b.goal}))
  await q(`insert into slotzo_private.play_milestones as old(account,badge,progress,earned)
    select $1,badge,score,case when score>=goal then now() end
    from jsonb_to_recordset($2::text::jsonb) as b(badge text,score int,goal int)
    on conflict(account,badge) do update set progress=excluded.progress,earned=coalesce(old.earned,excluded.earned)
    where old.progress<>excluded.progress or (old.earned is null and excluded.earned is not null)`,[a,JSON.stringify(awards)])
}

export async function backfill(q){
  for(const {account} of await q('select distinct account from slotzo_private.roster where present order by account'))
    await reconcile(q,account)
}
export async function activity(q,a,offset=0){
  return q(`with running as (
    select amount,stamp,sum(amount) over(order by stamp,token rows unbounded preceding) total
      from slotzo_private.play_awards where account=$1
  ) select * from (
    select token,stamp,amount,reason,m.sport,v.name from slotzo_private.play_awards x
    join slotzo_private.matches m on m.id=x.game left join slotzo_private.venues v on v.id=m.venue where x.account=$1
    union all select 'level:'||level,stamp,0,'Level reached · '||rank_name,null,null
      from running join jsonb_to_recordset($3::text::jsonb) as levels(level int,threshold int,rank_name text)
      on threshold>total-amount and threshold<=total
    union all select 'badge:'||badge,earned,0,'Achievement',null,null from slotzo_private.play_milestones
      where account=$1 and earned is not null
    ) events order by stamp desc, token limit 11 offset $2`,[a,offset,JSON.stringify(steps.map((threshold,i)=>({threshold,level:i+1,rank_name:ranks[i]})))])
}
export async function progress(q,a){
  const [record]=await q(`with played as (${played}), weeks as (
    select wk, count(*) total,(date_trunc('week',now() at time zone 'Asia/Kolkata')::date-wk)/7 age,
      row_number() over(order by wk desc)-1 n from (select date_trunc('week',day)::date wk from played) p group by wk
  ), eligible as (
    select r.present from slotzo_private.calendar c
    left join slotzo_private.matches m on (c.venue,c.day,c.hour,c.player)=(m.venue,m.day,m.hour,m.host)
    left join slotzo_private.roster r on r.game=m.id and r.account=$1
    where c.player is not null and (c.payment_link is null or c.paid) and (c.player=$1 or r.account=$1) and
    c.day+make_time(c.hour,0,0)+interval '1 hour'<=now() at time zone 'Asia/Kolkata'
  )
  select (select coalesce(sum(amount),0)::int from slotzo_private.play_awards where account=$1) xp,
    (select count(*)::int from (${peers}) others) mates,
    (select count(*)::int from weeks where age-n=(select min(age) from weeks) and age-n between 0 and 1) streak,
    (select max(total)::int from weeks) best_week,
    (select max(total)::int from (select count(*) total from played group by date_trunc('month',completed)) months) best_month,
    count(distinct venue)::int venues,count(*)::int games,
    count(*) filter(where date_trunc('month',completed)=date_trunc('month',now() at time zone 'Asia/Kolkata'))::int this_month,
    (select round(100.0*count(*) filter(where present)/nullif(count(*),0))::int from eligible) attendance,
    case when count(*)>=3 then mode() within group(order by to_char(day,'FMDay')) end busiest,
    case when count(*)>=3 then mode() within group(order by case when hour<12 then 'Morning' when hour<17 then 'Afternoon' else 'Evening' end) end band
    from played`,[a])
  const earned=await q('select badge,progress,earned,notified from slotzo_private.play_milestones where account=$1',[a])
  record.badges=badges.map(b=>({...b,progress:0,...earned.find(x=>x.badge===b.id)}))
  record.activity=await activity(q,a)
  return record
}
