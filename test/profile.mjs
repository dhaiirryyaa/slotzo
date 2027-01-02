import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { publicCard,rememberGoogle, profile, initProfile } from "../lib/profile.js";
const db = new PGlite();
// Model postgres.js encoding of direct JSONB parameters, which PGlite skips.
const q = async (s, args=[]) => {
  const bound=args.map((value,i)=>value!=null && s.includes('$'+(i+1)+'::jsonb') ? JSON.stringify(value) : value)
  return (await db.query(s,bound)).rows
}
await q("create schema slotzo_private");
await initProfile(q);
const a = { account: randomUUID(), username: "google-hidden" },
  b = { ...a, account: randomUUID() };
const read = async (u) => (await profile(q, u, "GET"))[1];
assert.equal((await read(a)).display_name, "");
const identity = {
  name: "Test User",
  email: "player@example.com",
  picture: "https://lh3.googleusercontent.com/photo",
};
await rememberGoogle(q, a.account, identity);
assert.equal((await read(a)).display_name, identity.name);
assert.equal((await read(a)).photo, identity.picture);
assert.equal(
  (await profile(q, a, "POST", { display_name: "<script>" }))[0],
  400,
);
await profile(q, a, "POST", {
  account: b.account,
  display_name: "Ace",
  phone: "1234567890",
  city: "Bengaluru",
  sports: "Tennis",
});
await rememberGoogle(q, a.account, identity);
assert.equal((await read(a)).display_name, "Ace");
assert.equal((await read(a)).phone, "1234567890");
assert.equal((await read(b)).phone, undefined);
assert.ok(!(await read(a)).public_key);
const edit={display_name:"Ace",city:"Bengaluru",locality:"Private street",sports:"Tennis",skills:{tennis:"Advanced"},bio:"Doubles",visible:true,email:"player@example.com",phone:"1234567890"};
const [,shared]=await profile(q,a,"POST",edit);
assert.equal(shared.skills.tennis,"Advanced");
assert.deepEqual(await publicCard(q,shared.public_key),{display_name:"Ace",bio:"Doubles",photo:null,sports:"Tennis",city:"Bengaluru"});
await profile(q,a,"POST",{...edit,visible:false});
assert.ok(!await publicCard(q,shared.public_key));
assert.equal((await profile(q,a,"POST",{...edit,skills:{tennis:"Legend"}}))[0],400);
const [,fresh]=await profile(q,a,'POST',{...edit,sports:' Tennis,tennis, , Tennis'})
assert.equal(fresh.sports,'Tennis')
assert.notEqual(fresh.public_key,shared.public_key)
assert.ok(!await publicCard(q,shared.public_key))
await q('insert into slotzo_private.deletion_requests(account) values ($1)',[a.account])
assert.ok(!await publicCard(q,fresh.public_key))
assert.equal((await profile(q,a,'POST',edit))[0],409)
await db.close();
