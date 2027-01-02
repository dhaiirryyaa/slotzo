import {horizon} from './horizon.js'
import {requestHours} from '../public/hours.js'
import {initInstant} from './instant.js'
import {installed} from './schema.js'
import { randomUUID } from "node:crypto";
export async function initHub(q) {
  await initInstant(q)
  if(await installed(q,['deletion_requests','promos','metrics','circles','inbox','flags','ignores','preferences','visits']))return
  for (const [table, fields] of Object.entries({
    deletion_requests:"account uuid primary key, requested_at timestamptz not null default now()",
    promos:
      "id uuid primary key default gen_random_uuid(), title text, code text, venue uuid references slotzo_private.venues(id), begins date, ends date",
    metrics:
      "day date default current_date, event text, hits int default 1, primary key(day,event)",
    circles:
      "id uuid primary key default gen_random_uuid(), host uuid, author text, starts timestamp, info jsonb, members jsonb default '{}', invite uuid default gen_random_uuid()",
    inbox:
      "id uuid primary key default gen_random_uuid(), recipient uuid, message text, created timestamp default now()",
    flags:
      "id uuid primary key default gen_random_uuid(), reporter uuid, subject uuid, reason text, created timestamp default now()",
    ignores: "viewer uuid, subject uuid, primary key(viewer,subject)",
    preferences: "account uuid primary key, settings jsonb",
    visits:
      "account uuid, venue uuid, viewed timestamp default now(), primary key(account,venue)",
  })) {
    await q(
      "create table if not exists slotzo_private." + table + "(" + fields + ")",
    );
    await q(
      "alter table slotzo_private." + table + " enable row level security",
    );
  }
}
const clean = (s, n = 80) =>
  typeof s === "string" ? s.trim().slice(0, n) : "";
const uuid = (s) =>
  typeof s === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
export async function hub(q, { account: a, username }, method, b, recipients=new Set()) {
  const ok = [200, {}],
    fail = [400, { error: "Check the details and try again." }],
    admin = a === process.env.SLOTZO_ADMIN_ID;
  const send = (id, msg) => {
    recipients.add(id);
    return q("insert into slotzo_private.inbox(recipient,message) values($1,$2)", [
      id,
      msg,
    ]);
  }
  if (method === "GET") {
    if(b.scope==='inbox'){
      const [payload]=await q(`select
        coalesce((select json_agg(n) from (select message,created from slotzo_private.inbox where recipient=$1 order by created desc limit 40) n),'[]') notices,
        coalesce((select json_agg(u) from (select v.name,c.day::text,c.hour from slotzo_private.calendar c join slotzo_private.venues v on v.id=c.venue where c.player=$1 and c.day+make_time(c.hour,0,0)>now() at time zone 'Asia/Kolkata' order by c.day,c.hour limit 5) u),'[]') upcoming`,[a])
      return [200,payload]
    }
    const games = await q(
      `select * from slotzo_private.circles c where starts>now() at time zone 'Asia/Kolkata'
 and (host=$1 or members ? ($1::uuid)::text or info->>'access'<>'Invite' or invite=$2)
 and not exists(select from slotzo_private.ignores where (viewer=$1 and subject=host) or (viewer=host and subject=$1))
 order by starts limit 200`,
      [a, uuid(b.invite) ? b.invite : null],
    );
    const cards = games.map(({ id, info, author, host, members, invite }) => ({
          id,
          ...info,
          author,
          count: 1 + Object.values(members).filter((m) => m.accepted).length,
          status:
            host === a
              ? "Host"
              : members[a]?.accepted
                ? "Joined"
                : members[a]
                  ? "Requested"
                  : "",
          ...(host === a ? { invite, requests: Object.values(members) } : {}),
        }));
    if(b.scope==='games') return [200,{games:cards}];
    const [{ settings } = {}] = await q(
      "select settings from slotzo_private.preferences where account=$1",
      [a],
    );
    const promos = await q(
      `select p.id,p.title,p.code,p.venue,p.begins::text,p.ends::text from slotzo_private.promos p join slotzo_private.venues v on v.id=p.venue where v.published and (now() at time zone 'Asia/Kolkata')::date between begins and ends`,
    );
    const slots=await horizon(q)
    const views=await q(`SELECT v.id,(SELECT count(*)::int FROM slotzo_private.visits r WHERE r.venue=v.id AND r.viewed>now()-interval '7 days') AS views
      FROM slotzo_private.venues v WHERE v.published`)
    return [
      200,
      {
        settings,
        promos,
        history: await q(
          "select distinct v.sport from slotzo_private.calendar c join slotzo_private.venues v on v.id=c.venue where c.player=$1 and c.day+make_time(c.hour,0,0)<now() at time zone 'Asia/Kolkata'",
          [a],
        ),
        upcoming: await q(
          "select v.name,c.day::text,c.hour from slotzo_private.calendar c join slotzo_private.venues v on v.id=c.venue where c.player=$1 and c.day+make_time(c.hour,0,0)>now() at time zone 'Asia/Kolkata' order by c.day,c.hour limit 5",
          [a],
        ),
        games: cards,
        notices: await q(
          "select message,created from slotzo_private.inbox where recipient=$1 order by created desc limit 40",
          [a],
        ),
        ranking:views.map(r=>({...r,...slots.get(r.id)})),
        ...(admin
          ? {
              campaigns: await q(
                "select id,title,begins::text,ends::text from slotzo_private.promos",
              ),
              stats: (
                await q(`select (select count(distinct account) from slotzo_private.sessions where expires>now()) as signed_in,
 (select count(*) from slotzo_private.calendar where player is not null) as reservations,
 (select count(*) from slotzo_private.calendar where paid) as paid,
 (select count(*) from slotzo_private.circles) as games`)
              )[0],
              metrics: await q(
                "select event,sum(hits)::int as hits from slotzo_private.metrics group by event",
              ),
              deletions:await q("SELECT account,requested_at FROM slotzo_private.deletion_requests ORDER BY requested_at LIMIT 100"),
              payments:await q(`SELECT x.id,v.name,x.amount,x.status,s.state AS transfer
                FROM slotzo_private.checkouts x JOIN slotzo_private.venues v ON v.id=x.venue
                LEFT JOIN slotzo_private.splits s ON s.checkout=x.id
                WHERE x.status IN ('failed','refunding') OR
                (x.status='confirmed' AND s.state IN ('failed','review','sending','waiting'))
                ORDER BY x.expires DESC LIMIT 100`),
              reports: await q(
                "select * from slotzo_private.flags order by created desc limit 100",
              ),
            }
          : {}),
      },
    ];
  }
  const { action, id } = b;
  if (
    admin &&
    action === "promo" &&
    uuid(b.venue) &&
    clean(b.title) &&
    /^\d{4}-\d\d-\d\d$/.test(b.begins) &&
    /^\d{4}-\d\d-\d\d$/.test(b.ends) &&
    b.ends >= b.begins
  ) {
    await q(
      "insert into slotzo_private.promos(title,code,venue,begins,ends) values($1,$2,$3,$4,$5)",
      [clean(b.title), clean(b.code), b.venue, b.begins, b.ends],
    );
    return ok;
  }
  if (admin && uuid(id) && action === "removePromo") {
    await q("delete from slotzo_private.promos where id=$1", [id]);
    return ok;
  }
  if (admin && uuid(id) && action === "unpublish") {
    await q("update slotzo_private.venues set published=false where id=$1", [
      id,
    ]);
    return ok;
  }
  if (action === "support" && clean(b.reason)) {
    await q(
      "insert into slotzo_private.flags(reporter,subject,reason) values($1,$1,$2)",
      [a, "Support @" + username + ": " + clean(b.reason, 500)],
    );
    return ok;
  }
  if (["plan", "search", "view"].includes(action)) {
    await q(
      "insert into slotzo_private.metrics(event) values($1) on conflict(day,event) do update set hits=slotzo_private.metrics.hits+1",
      [action],
    );
    if (action === "search") return ok;
  }
  if (action === "prefs") {
    const settings = {
      area: clean(b.area),
      interests: Array.isArray(b.interests)
        ? b.interests.slice(0, 32).map((x) => clean(x))
        : [],
      personal: !!b.personal,
      alerts: !!b.alerts,
    };
    await q(
      "insert into slotzo_private.preferences values($1,$2::text::jsonb) on conflict(account) do update set settings=excluded.settings",
      [a, JSON.stringify(settings)],
    );
    return ok;
  }
  if (action === "view" && uuid(id)) {
    await q(
      "insert into slotzo_private.visits(account,venue) select $1,id from slotzo_private.venues where id=$2 and published on conflict(account,venue) do update set viewed=now()",
      [a, id],
    );
    return ok;
  }
  if (action === "resolve" && admin && uuid(id)) {
    const [ticket]=await q("delete from slotzo_private.flags where id=$1 returning reporter", [id]);
    if(!ticket)return fail
    if(clean(b.reply))await send(ticket.reporter,"SlotZo support · "+clean(b.reply,500))
    return ok;
  }
  const date = clean(b.date),
    hour = Number(b.hour),
    start = date + "T" + String(hour).padStart(2, "0") + ":00";
  if (["plan", "host"].includes(action)) {
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isInteger(hour) ||
      hour < 0 ||
      hour > 23 ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      return fail;
    if (action === "plan") {
      if (
        !Number.isInteger(b.duration) ||
        b.duration < 1 ||
        b.duration > 24 ||
        !Number.isFinite(b.total) ||
        b.total < 0
      )
        return fail;
      const options=await q(
          `select v.id,h as hour,v.price,v.hours from slotzo_private.venues v
 cross join generate_series($2::int,least(23,$3::int-1)) h
 where published and v.owner<>$4 and v.price<=$5
 and not exists(select from slotzo_private.calendar where venue=v.id and day=$1 and hour=h and (player is not null or block_reason is not null))
 and not exists(select from slotzo_private.checkouts where venue=v.id and day=$1 and hour=h and status='pending' and expires>now())
 and $1::date+make_time(h,0,0)>(now() at time zone 'Asia/Kolkata')+interval '16 minutes' and coalesce((v.info->>'capacity')::int,10000)>=$7 and ($8='Any' or v.info->>'setting' in ($8,'Both'))
 and strpos(lower(v.area), lower($6))>0 order by h,v.price`,
          [
            date,
            hour,
            hour + b.duration,
            a,
            b.total,
            clean(b.area),
            Number(b.size) || 1,
            clean(b.setting) || "Any",
          ],
        )
      return [200,options.filter(r=>requestHours(r.hours,date).includes(r.hour)).map(({id,hour,price})=>({id,hour,price}))]
    }
    if (!(Date.parse(start + ":00+05:30") > Date.now())) return fail;
  }
  let g;
  if (uuid(id)) {
    [g] = await q(
      "select * from slotzo_private.circles where id=$1 and starts>now() at time zone 'Asia/Kolkata' for update",
      [id],
    );
    if (!g) return fail;
  }
  if (action === "host") {
    if (id && (!g || g.host !== a)) return fail;
    const info = {
      sport: clean(b.sport),
      place: clean(b.place),
      area: clean(b.area),
      date,
      hour,
      skill: clean(b.skill),
      access: clean(b.access),
      rules: clean(b.rules, 500),
      limit: Number(b.limit),
      cost: Number(b.cost),
    };
    if (
      !info.sport ||
      !info.place ||
      !info.area ||
      !["Open", "Approval", "Invite"].includes(info.access) ||
      !Number.isInteger(info.limit) ||
      info.limit < 2 ||
      info.limit > 100 ||
      !Number.isInteger(info.cost) ||
      info.cost < 0 ||
      info.cost > 100000
    )
      return fail;
    const [match] = await q(
      "select id from slotzo_private.venues where lower(name)=lower($1) and published",
      [info.place],
    );
    if (
      match &&
      !(
        await q(
          "select 1 from slotzo_private.calendar where venue=$1 and player=$2 and day=$3 and hour=$4",
          [match.id, a, date, hour],
        )
      ).length
    )
      return [409, { error: "Reserve this venue and hour first." }];
    if (!g)
      await q(
        "insert into slotzo_private.circles(host,author,starts,info) values($1,$2,$3,$4::text::jsonb)",
        [a, username, start, JSON.stringify(info)],
      );
    else {
      if (
        Object.values(g.members).filter((m) => m.accepted).length >= info.limit
      )
        return fail;
      await q(
        "update slotzo_private.circles set starts=$1,info=$2::text::jsonb where id=$3",
        [start, JSON.stringify(info), id],
      );
      for (const u of Object.keys(g.members))
        await send(
          u,
          info.sport + " updated. Review time, location and costs.",
        );
    }
    return ok;
  }
  if (!g) return fail;
  const { host, info, members } = g;
  if (
    host !== a &&
    info.access === "Invite" &&
    b.invite !== g.invite &&
    !members[a]
  )
    return fail;
  const full =
    Object.values(members).filter((m) => m.accepted).length + 1 >= info.limit;
  if (host === a) {
    if (action === "cancel") {
      await q("delete from slotzo_private.circles where id=$1", [id]);
      for (const u of Object.keys(members))
        await send(u, info.sport + " at " + info.place + " cancelled");
      return ok;
    }
    const target = Object.keys(members).find((u) => members[u].key === b.key);
    if (
      !target ||
      !["approve", "reject"].includes(action) ||
      (full && action === "approve")
    )
      return fail;
    if (action === "approve") members[target].accepted = true;
    else delete members[target];
    await send(
      target,
      info.sport + " · " + (action === "approve" ? "Accepted" : "Removed"),
    );
  } else if (action === "report" && clean(b.reason)) {
    await q(
      "insert into slotzo_private.flags(reporter,subject,reason) values($1,$2,$3)",
      [a, host, id + " " + info.sport + " " + clean(b.reason, 500)],
    );
    return ok;
  } else if (action === "leave" || action === "block") {
    if (action === "block")
      await q(
        "insert into slotzo_private.ignores values($1,$2) on conflict do nothing",
        [a, host],
      );
    if (members[a]) await send(host, username + " left " + info.sport);
    delete members[a];
  } else if (action === "join" && !members[a] && !full) {
    if (
      (
        await q(
          "select from slotzo_private.ignores where (viewer=$1 and subject=$2) or (viewer=$2 and subject=$1)",
          [a, host],
        )
      ).length
    )
      return fail;
    members[a] = {
      key: randomUUID(),
      name: username,
      accepted: info.access !== "Approval",
    };
    await send(
      host,
      username +
        (members[a].accepted ? " joined " : " requested to join ") +
        info.sport,
    );
  } else return [409, { error: "Game changed or full. Refresh Community." }];
  await q(
    "update slotzo_private.circles set members=$1::text::jsonb where id=$2",
    [JSON.stringify(members), id],
  );
  if(action==='join'){
    recipients.add(a)
    const joined=members[a].accepted
    const message=(joined?'You joined ':'Request sent for ')+info.sport+' at '+info.place+' · '+info.date+' · '+info.hour+':00 IST'
    const [notice]=await q("insert into slotzo_private.inbox(recipient,message) values($1,$2) returning message,created",[a,message])
    return [200,{status:joined?'Joined':'Requested',count:1+Object.values(members).filter(m=>m.accepted).length,notice}]
  }
  return ok;
}
