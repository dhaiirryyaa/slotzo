import {updates} from '../lib/push.js'
import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { initVenues } from "../lib/venues.js";
import { initCalendar } from "../lib/calendar.js";
import { initHub, hub } from "../lib/hub.js";
const db = new PGlite();
const q = async (s, a) => (await db.query(s, a)).rows;
await q("create schema slotzo_private");
await initVenues(q);
await initCalendar(q);
await initHub(q);
const catalogueOnly = async (statement) => {
  assert.match(statement,/pg_catalog/);
  return q(statement);
};
await initHub(catalogueOnly);
await initVenues(catalogueOnly);
await initCalendar(catalogueOnly);
const [a, b, c] = ["host", "player", "other"].map((username) => ({
  account: randomUUID(),
  username,
}));
const post = (user, data) => hub(q, user, "POST", data);
const get = async (user, invite) => (await hub(q, user, "GET", { invite }))[1];
const game = {
  action: "host",
  sport: "Football",
  place: "Local park",
  area: "South",
  date: "2099-01-01",
  hour: 10,
  limit: 2,
  cost: 0,
  access: "Invite",
};
assert.equal((await post(a, game))[0], 200);
const [{ id, invite }] = (await get(a)).games;
assert.equal((await get(b)).games.length, 0);
assert.equal((await post(b, { action: "join", id }))[0], 400);
const scoped = async (user, scope) => (await hub(q,user,"GET",{scope}))[1];
assert.deepEqual(await scoped(b,"games"), {games:[]});
const recipients=new Set()
const [code,joined] = await hub(q,b,"POST",{action:"join",id,invite},recipients);
assert.deepEqual(recipients,new Set([a.account,b.account]));
assert.equal(code,200);
assert.equal(joined.status,"Joined");
assert.equal(joined.count,2);
assert.match(joined.notice.message,/You joined Football/);
assert.equal((await scoped(b,"games")).games[0].invite,undefined);
assert.equal((await post(b,{action:"join",id,invite}))[0],409);
assert.deepEqual((await scoped(b,"inbox")).notices.map(n=>n.message),[joined.notice.message]);
assert.equal((await post(c, { action: "join", id, invite }))[0], 409);
assert.equal((await post(b, { action: "cancel", id }))[0], 409);
await q("select pg_sleep(0.01)")
const alerts=await updates(q,b.account,0)
assert.equal(alerts.messages[0].message,joined.notice.message)
assert.equal(alerts.booked,false)
assert.deepEqual((await updates(q,c.account,0)).messages,[])
assert.deepEqual((await updates(q,b.account,alerts.cursor)).messages,[])
await post(b, { action: "leave", id });
await post(a, { ...game, id, access: "Approval" });
const [,request]=await post(c, { action: "join", id });
assert.equal(request.status,"Requested");
assert.equal(request.count,1);
assert.match(request.notice.message,/Request sent/);
const key = (await get(a)).games[0].requests[0].key;
await post(a, { action: "approve", id, key });
assert.equal((await get(c)).games[0].status, "Joined");
assert.equal((await get(c)).games[0].requests, undefined);
await post(c, { action: "block", id });
assert.equal((await get(c)).games.length, 0);
assert.deepEqual(
  await post(a, { ...game, action: "plan", total: 500, duration: 2 }),
  [200, []],
);
const v = randomUUID();
await q(
  "insert into slotzo_private.venues(id,owner,name,sport,area,address,price,hours,phone,published,info) values($1,$2,'Court','Tennis','South','Street',500,'Mon–Sun · 10:00 – 11:00','1234567890',true,$3)",
  [v, a.account, JSON.stringify({ capacity: "4", setting: "Indoor" })],
);

const p = {
  ...game,
  action: "plan",
  total: 500,
  duration: 2,
  size: 4,
  setting: "Indoor",
};
assert.equal((await post(b, p))[1].length, 1);
for (const opts of [
  { size: 5 },
  { setting: "Outdoor" },
  { total: 499 },
  { area: "North" },
])
  assert.deepEqual(await post(b, { ...p, ...opts }), [200, []]);
await post(b, { action: "view", id: v });
assert.equal((await get(a)).ranking[0].views, 1);
await q("insert into slotzo_private.calendar(venue,day,hour,player) values($1,'2099-01-01',10,$2)",[v,a.account]);
assert.deepEqual(await post(b, p), [200, []]);
await q(
  "create table slotzo_private.sessions(account uuid,expires timestamptz)",
);
process.env.SLOTZO_ADMIN_ID = a.account;
const offer = {
  action: "promo",
  title: "Trial",
  venue: v,
  begins: "2000-01-01",
  ends: "2099-01-01",
};
assert.equal((await post(b, offer))[0], 400);
assert.equal((await post(a, offer))[0], 200);
assert.equal((await get(b)).promos.length, 1);
assert.equal((await get(b)).stats, undefined);
assert.equal((await get(a)).campaigns.length, 1);
await post(b,{action:'support',reason:'Booking help'})
const reports=(await get(a)).reports
const ticket=reports.find(r=>r.reason.includes('Booking help'))
assert.equal((await get(b)).payments,undefined)
assert.equal((await get(b)).deletions,undefined)
const reply={action:'resolve',id:ticket.id,reply:'Test response'}
assert.equal((await post(c,reply))[0],400)
assert.equal((await post(a,reply))[0],200)
assert.equal((await post(a,reply))[0],400)
assert.equal((await get(b)).notices.filter(n=>n.message.includes('Test response')).length,1)
await db.close();
