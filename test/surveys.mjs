import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { backfill,activity } from "../lib/progress.js";
import { initHub } from "../lib/hub.js";
import { initSurveys, surveys } from "../lib/surveys.js";
const db = new PGlite();
await db.exec(`create schema slotzo_private;
create table slotzo_private.venues(id uuid primary key,owner uuid,name text,sport text);
create table slotzo_private.calendar(venue uuid,day date,hour int,player uuid,guest text,payment_link text,paid boolean default false)`);
// Model postgres.js encoding of direct JSONB parameters, which PGlite skips.
const q = async (s, args=[]) => {
  const bound=args.map((value,i)=>value!=null && s.includes('$'+(i+1)+'::jsonb') ? JSON.stringify(value) : value)
  return (await db.query(s,bound)).rows
}
await initHub(q);
await initSurveys(q);
const [owner, a, b, c, v] = Array.from({ length: 5 }, () => randomUUID());
await q("insert into slotzo_private.venues values($1,$2,'Ace','Badminton')", [
  v,
  owner,
]);
await q(
  "insert into slotzo_private.calendar values($1,current_date-1,12,$2,'A')",
  [v, a],
);
await q(
  `insert into slotzo_private.circles(host,starts,info,members) values($1,current_date-1+time '12:00','{"place":"Ace"}',$2)`,
  [a, JSON.stringify({ [b]: { name: "B", accepted: true } })],
);
const call = (account, data) =>
  surveys(q, { account, username: "test" }, data ? "POST" : "GET", data);
const read = async (account) => (await call(account))[1];
await q("insert into slotzo_private.calendar values($1,current_date-1,10,$2,'A','pending',false)",[v,a]);
const empty=await read(b);
assert.equal(empty.xp,0)
assert.equal(empty.record.games,0)
assert.equal(empty.record.attendance,null)
assert.equal(empty.record.venues,0)
assert.equal(empty.record.streak,0)
assert.equal(empty.record.activity.length,0)
assert.ok(empty.record.badges.every(b=>!b.earned))
const rows = (await read(owner)).games;
assert.equal(rows.length, 2);
const game = rows[0].id;
const ask = { action: "ask", code: (await read(c)).code, game };
assert.equal((await call(a, ask))[0], 200);
const rate = {
  action: "rate",
  game,
  target: rows.find((r) => r.nickname === "A").target,
  skill: 4,
  teamwork: 3,
  fair: 2,
};
assert.equal((await call(b, rate))[0], 409);
for (const { target } of (await read(owner)).games) {
  const confirm = { action: "confirm", game, target };
  assert.equal((await call(a, confirm))[0], 409);
  assert.equal((await call(owner, confirm))[0], 200);
}
assert.equal((await read(b)).games.filter((x) => x.pending).length, 2);
assert.equal((await call(a, rate))[0], 409);
assert.equal((await call(b, rate))[0], 200);
assert.equal((await call(b, rate))[0], 409);
assert.equal((await read(b)).xp, 40);
assert.equal((await read(b)).record.mates, 2);
assert.equal((await read(b)).record.activity.filter(e=>e.reason==="Verified game").length, 1);
assert.equal((await read(a)).xp, 35);
assert.equal(Number((await read(a)).stats[0].score), 3);
await backfill(q);
await backfill(q);
const after=await read(a);
assert.equal(after.xp,35);
assert.equal(after.record.attendance,100);
assert.equal(after.record.venues,1);
await q("insert into slotzo_private.calendar values($1,current_date-1,7,$2,'A',null,true)",[v,a])
assert.equal((await read(a)).record.attendance,50)
assert.equal((await read(a)).xp,35)
await q("update slotzo_private.calendar set player=null where hour=7")
assert.equal((await read(a)).record.attendance,100)
assert.equal(after.record.badges.filter(x=>x.id==="first"&&x.earned).length,1);
assert.equal((await activity(q,a)).filter(x=>x.reason==="First game in sport").length,1);
await q("insert into slotzo_private.ignores values($1,$2)",[b,a]);
assert.equal((await read(a)).record.mates,1);
assert.ok((await call(a,{action:"claimBadges"}))[1].includes("first"));
assert.deepEqual((await call(a,{action:"claimBadges"}))[1],[]);
await assert.rejects(q("update slotzo_private.play_awards set amount=1000"),/append-only/);
// Historical rows are reconciled once, even if the migration is replayed.
for(let n=0;n<11;n++){
  const [{id}]=await q(`insert into slotzo_private.matches(venue,day,hour,sport,host)
    values($1,date '2020-01-06',$2,$3,$4) returning id`,[v,n,n%2?'badminton':'Tennis',a]);
  await q('insert into slotzo_private.roster(game,account,present) values($1,$2,true)',[id,a]);
}
await backfill(q);
await backfill(q);
const history=await read(a);
assert.equal(history.xp,35+110+25+20);
assert.equal(history.record.best_week,11);
assert.equal(history.stats.length,2);
assert.equal(history.record.badges.find(x=>x.id==='ten').progress,12);
const full=[...(await activity(q,a)).slice(0,10),...await activity(q,a,10)];
assert.equal(full.filter(e=>e.token==='level:2').length,1);
assert.equal(new Set(full.map(e=>e.token)).size,full.length);
await db.close();
