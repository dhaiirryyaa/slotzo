import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { initHub } from "../lib/hub.js";
import { initSurveys, surveys } from "../lib/surveys.js";
const db = new PGlite();
await db.exec(`create schema slotzo_private;
create table slotzo_private.venues(id uuid primary key,owner uuid,name text,sport text);
create table slotzo_private.calendar(venue uuid,day date,hour int,player uuid,guest text)`);
const q = async (s, args) => (await db.query(s, args)).rows;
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
assert.equal((await read(b)).record.activity.length, 1);
assert.equal((await read(a)).xp, 35);
assert.equal(Number((await read(a)).stats[0].score), 3);
await db.close();
