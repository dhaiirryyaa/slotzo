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
const [owner,a,b]=[randomUUID(),randomUUID(),randomUUID()]
const rows=async(sql,args=[])=>(await db.query(sql,args)).rows
const as=async id=>rows("select set_config('request.jwt.claim.sub',$1,false)",[id])
await rows('insert into auth.users values ($1),($2),($3)',[owner,a,b])
await db.exec('set role anon')
await assert.rejects(rows('select * from sz_venues'))
await db.exec('set role authenticated')
await as(owner)
const [{id}]=await rows("insert into sz_venues(name,sport,area,address,hourly_inr) values ('Court','Tennis','North','Road',500) returning id")
await rows("insert into storage.objects values('sz-user-media',$1)",[owner+'/avatar.jpg'])
await as(a)
assert.deepEqual(await rows('select * from storage.objects'),[])
await assert.rejects(rows("insert into storage.objects values('sz-user-media',$1)",[owner+'/fake.jpg']))
assert.deepEqual(await rows('select * from sz_venues'),[])
await as(owner)
await rows('update sz_venues set published=true')
const [{id:slot}]=await rows("insert into sz_slots(venue_id,starts_at) values ($1,(current_date+3+time '10:00') at time zone 'Asia/Kolkata') returning id",[id])
const setOpen=open=>rows('select sz_set_open($1,$2)',[slot,open])
await setOpen(false)
await as(a)
await assert.rejects(setOpen(true))
await as(owner)
await setOpen(true)
const reserve=price=>rows('select sz_reserve($1,$2) as id',[slot,price])
await assert.rejects(reserve(500))
await as(a)
assert.equal((await rows('select * from sz_venues')).length,1)
assert.deepEqual(await rows('update sz_venues set hourly_inr=1 returning id'),[])
await assert.rejects(rows('update sz_slots set available=false'))
await assert.rejects(reserve(1))
const [{id:booking}]=await reserve(500)
await as(b)
await assert.rejects(reserve(500))
assert.deepEqual(await rows('select * from sz_bookings'),[])
const cancel=()=>rows('select sz_cancel($1)',[booking])
await assert.rejects(cancel())
await as(owner)
assert.equal((await rows('select * from sz_bookings')).length,1)
await assert.rejects(setOpen(true))
await as(a)
await cancel()
await as(owner)
await setOpen(false)
await as(b)
await assert.rejects(reserve(500))
await as(owner)
await setOpen(true)
await as(b)
await reserve(500)
await as(a)
await assert.rejects(cancel())
assert.equal((await rows('select available from sz_slots'))[0].available,false)
await db.close()
