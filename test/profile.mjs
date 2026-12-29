import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { rememberGoogle, profile, initProfile } from "../lib/profile.js";
const db = new PGlite();
const q = async (s, a) => (await db.query(s, a)).rows;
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
await db.close();
