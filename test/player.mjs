import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

// Model Supabase-managed schemas, then run the exact migration under PostgreSQL.
const db = new PGlite()
await db.exec(`
 create role anon; create role authenticated;
 create schema auth; create schema storage;
 grant usage on schema auth,storage to authenticated,anon;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as
 $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant all on storage.objects to authenticated;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 create publication supabase_realtime;`)
await db.exec(readFileSync('native/supabase/migrations/202612290001_slotzo.sql','utf8'))
const sql=readFileSync('native/supabase/migrations/001_slotzo_player_ecosystem.sql','utf8')
await db.exec(sql)
await db.exec(sql)
const [a,b,c,id]=Array.from({length:4},()=>randomUUID())
const query=async s=>(await db.query(s)).rows[0]
await db.exec(`insert into auth.users values ('${a}'),('${b}'),('${c}');
insert into bookings(booking_id,venue_id,sport_id,participant_user_ids,status,attendance_verified,completed_at)
values('${id}','court','tennis','{${a},${b},${c}}','completed',true,now());
insert into attendance values ('${id}','${a}',true,true),('${id}','${b}',true,false),('${id}','${c}',false,false);
select complete_booking_rewards('${id}');select complete_booking_rewards('${id}');
set role authenticated; set request.jwt.claim.sub='${a}'`)
const profile=async()=> (await query(`select play_id('${a}') p`)).p
assert.equal((await profile()).play_xp_total,40)
assert.equal((await profile()).total_playmates,1)
assert.equal((await profile()).rows.filter(r=>r.booking_id).length,1)
const rate=async x=>(await query(`select submit_peer_rating('${id}','${x}',4,'good','excellent','on_time') r`)).r
assert.equal(await rate(c),'ineligible')
assert.equal(await rate(b),'received')
assert.equal(await rate(b),'duplicate')
for(const s of ['select * from peer_ratings','update player_profiles set play_xp_total=99',`select complete_booking_rewards('${id}')`])await assert.rejects(query(s))
await db.exec('reset role')
await assert.rejects(query('delete from xp_transactions'))
const venue=randomUUID(),slot=randomUUID(),res=randomUUID()
await db.exec(`create schema slotzo_private;
create table slotzo_private.calendar(venue uuid,day date,hour int,player uuid);
create table slotzo_private.venues(id uuid,sport text);
insert into slotzo_private.venues values('${venue}','badminton');
insert into slotzo_private.calendar values('${venue}',current_date-5,12,'${c}');
insert into sz_venues(id,owner_id,name,sport,area,address,hourly_inr) values('${venue}','${c}','Arena','tennis','Town','Lane',100);
insert into sz_slots(id,venue_id,starts_at) values('${slot}','${venue}',(current_date-5+time '10:00') at time zone 'Asia/Kolkata');
insert into sz_bookings(id,slot_id,player_id,amount_inr) values('${res}','${slot}','${a}',100)`)
const calendar=`select sz_internal.verify_calendar('${venue}',current_date-5,12,'{}','{${a}}')`
await assert.rejects(query(calendar))
await query(`insert into sz_internal.account_links values('${c}','${a}')`)
assert.deepEqual(await query(calendar),await query(calendar))
await query(`select sz_internal.verify_native('${res}','{}','{${a}}')`)
assert.equal((await profile()).total_verified_games,3)
assert.equal((await profile()).playpoints_balance,3)
await db.exec(`update public.users set public_profile_setting=false where user_id='${b}';
set role authenticated`)
assert.equal(await query(`select * from player_profiles where user_id='${b}'`),undefined)
assert.equal((await profile()).rows.filter(r=>r.section==='PlayRank').length,1)
await db.exec('reset role')
for(let i=0;i<5;i++) await query(`select sz_internal.record_game('game${i}','gym','tennis',now(),'{${a}}','{${a}}','{${a}}')`)
assert.equal((await profile()).current_level,2)
assert.equal((await query("select count(*) n from xp_transactions where reason like 'recognition:%'")).n,1)
assert.equal((await query("select count(*) n from xp_transactions where reason like 'goal:%'")).n,1)
await db.close()
console.log('Player checks passed')
