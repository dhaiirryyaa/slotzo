import {backfill,reconcile,progress,ranks,steps} from './progress.js'
import { installed } from "./schema.js";

export async function initSurveys(q) {
  const schema = {
    play_ids:
      "account uuid primary key, code text unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)), nickname text not null",
    matches:
      "id uuid primary key default gen_random_uuid(), venue uuid, day date, hour int, sport text, host uuid, unique(venue,day,hour)",
    roster:
      "ticket uuid unique default gen_random_uuid(),game uuid references slotzo_private.matches, account uuid, nickname text, present boolean default false, primary key(game,account)",
    surveys:
      "game uuid,rater uuid,target uuid,skill int check(skill between 1 and 4), teamwork int check(teamwork between 1 and 3),fair int check(fair between 1 and 3),created timestamptz default now(), primary key(game,rater,target),check(rater<>target),foreign key(game,rater) references slotzo_private.roster, foreign key(game,target) references slotzo_private.roster",
    play_awards:"account uuid,token text,game uuid references slotzo_private.matches,amount int not null,reason text not null,stamp timestamptz not null,primary key(account,token)",
    play_milestones:"account uuid,badge text,progress int,earned timestamptz,notified timestamptz,primary key(account,badge)",
  };
  if (await installed(q, Object.keys(schema),["roster.verified_at"])) return;
  for (const [name, cols] of Object.entries(schema)) {
    await q(
      "create table if not exists slotzo_private." + name + "(" + cols + ")",
    );
    await q(
      "alter table slotzo_private." + name + " enable row level security",
    );
  }
  await q("alter table slotzo_private.roster add column if not exists verified_at timestamptz");
  await q("create index if not exists awards_timeline on slotzo_private.play_awards(account,stamp desc)");
  await q(`create or replace function slotzo_private.protect_play_awards() returns trigger language plpgsql as $$
    begin raise exception 'Awards are append-only. Record a separate correction.'; end $$`);
  await q(`create or replace trigger protect_awards before update or delete on slotzo_private.play_awards
    for each row execute function slotzo_private.protect_play_awards()`);
  await backfill(q);
  await q(
    "create index if not exists roster_player on slotzo_private.roster(account,game)",
  );
}
const recent = `(c.payment_link is null or c.paid) and (c.day+make_time(c.hour,0,0)+interval '1 hour') between (now() at time zone 'Asia/Kolkata')-interval '72 hours' and (now() at time zone 'Asia/Kolkata')`;
const fail = (error) => [409, { error }];
export async function surveys(q, { account: a, username }, method, b) {
  // All operations run in the API transaction. Never trust client-provided names or match times.
  const [{ code }] = await q(
    `insert into slotzo_private.play_ids(account,nickname) values($1,$2)
    on conflict(account) do update set nickname=excluded.nickname returning code`,
    [a, username],
  );
  if (method === "POST") {
    if (b.action==="claimBadges"){
      const rows=await q(`update slotzo_private.play_milestones set notified=now()
        where account=$1 and earned is not null and notified is null returning badge`,[a]);
      return [200,rows.map(r=>r.badge)];
    }
    if (!/^[0-9a-f-]{36}$/.test(b.game)) return fail("Invalid match");
    const [game] = await q(
      `select m.host,v.owner from slotzo_private.matches m join slotzo_private.venues v on v.id=m.venue
      join slotzo_private.calendar c on (c.venue,c.day,c.hour,c.player)=(m.venue,m.day,m.hour,m.host)
      where m.id::text=$1 and ${recent} for update of m`,
      [b.game],
    );
    if (!game) return fail("The 72-hour rating window has closed.");
    if (b.action === "ask" && game.host === a) {
      const rows = await q(
        `insert into slotzo_private.roster(game,account,nickname)
        select $1,account,nickname from slotzo_private.play_ids where code=$2 and account<>$3 and account<>$4
        and (select count(*) from slotzo_private.roster where game=$1)<100
        and not exists(select from slotzo_private.ignores where (viewer=account and subject=$3) or (viewer=$3 and subject=account))
        on conflict do nothing returning game`,
        [b.game, String(b.code).trim().toUpperCase(), a, game.owner],
      );
      return rows.length
        ? [200, {}]
        : fail("Check their Play ID. They may already be listed.");
    }
    if (b.action === "confirm" && game.owner === a) {
      const rows = await q(
        `update slotzo_private.roster set present=true,verified_at=now() where game=$1 and ticket::text=$2 and account<>$3 and not present returning game`,
        [b.game, b.target, a],
      );
      if (rows.length) {
        for(const {account} of await q("select account from slotzo_private.roster where game=$1 and present order by account",[b.game])) await reconcile(q,account)
        return [200, {}];
      }
    }
    if (
      b.action === "rate" &&
      [1, 2, 3, 4].includes(b.skill) &&
      [1, 2, 3].includes(b.teamwork) &&
      [1, 2, 3].includes(b.fair)
    ) {
      const rows = await q(
        `insert into slotzo_private.surveys(game,rater,target,skill,teamwork,fair)
        select x.game,x.account,y.account,$4,$5,$6 from slotzo_private.roster x join slotzo_private.roster y using(game)
        where x.game=$1 and x.account=$2 and y.ticket::text=$3 and x.present and y.present and x.account<>y.account
        and not exists(select from slotzo_private.ignores where (viewer=x.account and subject=y.account) or (viewer=y.account and subject=x.account))
        on conflict do nothing returning game`,
        [b.game, a, b.target, b.skill, b.teamwork, b.fair],
      );
      if (rows.length) {await reconcile(q,a);return [200, {}];}
    }
    return fail("Already submitted or attendance not verified.");
  }
  // Snapshot a court only after the booked hour ends. Accepted community members still need check-in.
  await q(
    `insert into slotzo_private.matches(venue,day,hour,sport,host)
    select c.venue,c.day,c.hour,v.sport,c.player from slotzo_private.calendar c join slotzo_private.venues v on v.id=c.venue
    where c.player is not null and (v.owner=$1 or c.player=$1) and ${recent} order by c.venue,c.day,c.hour on conflict do nothing`,
    [a],
  );
  await q(
    `with games as (select m.id,c.guest,m.host,m.venue,c.day,c.hour,v.name,v.owner from slotzo_private.matches m
    join slotzo_private.calendar c using(venue,day,hour) join slotzo_private.venues v on v.id=m.venue
    where (v.owner=$1 or m.host=$1) and m.host=c.player and ${recent})
    insert into slotzo_private.roster(game,account,nickname)
    select id,host,guest from games union all
    select g.id,k::uuid,val->>'name' from games g join slotzo_private.circles x on x.host=g.host
      and x.starts=g.day+make_time(g.hour,0,0) and lower(x.info->>'place')=lower(g.name)
      cross join lateral jsonb_each(x.members) as member(k,val)
      where val->>'accepted'='true' and k<>g.owner::text
    order by 1,2 on conflict do nothing`,
    [a],
  );
  const games = await q(
    `select m.id,v.name,m.sport,m.day::text,m.hour,v.owner=$1 as owner,m.host=$1 as host,
    r.ticket as target,case when r.nickname like 'google-%' then
    coalesce(nullif(pid.nickname,'Player'),'Player '||upper(left(r.ticket::text,4)))
    else coalesce(nullif(pid.nickname,'Player'),r.nickname) end as nickname,r.present,r.account=$1 as me,
    coalesce(mine.present and r.present and r.account<>$1 and s.game is null,false) as pending
    from slotzo_private.matches m join slotzo_private.venues v on v.id=m.venue
    join slotzo_private.calendar c using(venue,day,hour)
    join slotzo_private.roster r on r.game=m.id left join slotzo_private.play_ids pid on pid.account=r.account left join slotzo_private.roster mine on mine.game=m.id and mine.account=$1
    left join slotzo_private.surveys s on s.game=m.id and s.rater=$1 and s.target=r.account
    where ${recent} and m.host=c.player and (v.owner=$1 or mine.account is not null)
    and (v.owner=$1 or r.account=$1 or m.host=$1 or (mine.present and r.present))
    and not exists(select from slotzo_private.ignores where (viewer=$1 and subject=r.account) or (viewer=r.account and subject=$1))
    order by m.day desc,m.hour desc,r.nickname`,
    [a],
  );
  const stats = await q(
    `with played as (
    select m.id,initcap(lower(trim(m.sport))) sport
    from slotzo_private.matches m join slotzo_private.roster r on r.game=m.id where r.account=$1 and r.present)
    select sport,count(*)::int as games,
    (select round((5+sum(skill*w))/(2+sum(w)),2) from
      (select skill,exp(-extract(epoch from now()-created)/7776000) w from slotzo_private.surveys s
      join played p on p.id=s.game where s.target=$1 and p.sport=t.sport) ratings) score
    from played t group by sport order by games desc,sport`,
    [a],
  );
  const [cred] = await q(
    `select round(100*avg((teamwork>=2)::int))::int teamwork,
    round(100*avg((fair>=2)::int))::int fair from slotzo_private.surveys where target=$1 having count(distinct rater)>=3`,
    [a],
  );
  const record=await progress(q,a)
  return [200, { code, games, stats, xp:record.xp, cred, record, ranks, steps }];
}
