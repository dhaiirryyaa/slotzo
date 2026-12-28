-- Apply once to a dedicated Supabase staging project. No writes to slotzo_private.
begin;
create schema if not exists sz_internal;
revoke all on schema sz_internal from public, anon, authenticated;

create table public.sz_profiles (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 64),
  area text check (length(area)<=100),
  created_at timestamptz not null default now()
);
create table public.sz_venues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete restrict,
  name text not null check(length(trim(name)) between 1 and 100),
  sport text not null check(length(trim(sport)) between 1 and 48),
  area text not null check(length(trim(area)) between 1 and 128),
  address text not null check(length(trim(address)) between 1 and 400),
  hourly_inr integer not null check(hourly_inr between 1 and 100000),
  cover_path text check (cover_path ~ '^[a-f0-9-]{36}/[A-Za-z0-9_-]{1,100}\.(jpg|jpeg|webp|png)$'
                         and split_part(cover_path,'/',1)=owner_id::text),
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
create index sz_feed on public.sz_venues(updated_at desc,id) where published;
create index sz_owner on public.sz_venues(owner_id);
create table public.sz_favorites (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  venue_id uuid not null references public.sz_venues on delete cascade,
  primary key(user_id,venue_id)
);
create index sz_fav_venue on public.sz_favorites(venue_id);
-- One court per listing, fixed hour windows, stored as instants.
create table public.sz_slots (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.sz_venues on delete restrict,
  starts_at timestamptz not null check (isfinite(starts_at) and
    date_trunc('hour', starts_at at time zone 'Asia/Kolkata') = starts_at at time zone 'Asia/Kolkata'),
  available boolean not null default true,
  unique(venue_id,starts_at)
);
create index sz_open on public.sz_slots(starts_at) where available;
create table public.sz_bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references public.sz_slots on delete restrict,
  player_id uuid not null references auth.users on delete restrict,
  amount_inr integer not null check(amount_inr>0),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
create unique index sz_one_active on public.sz_bookings(slot_id) where cancelled_at is null;
create index sz_player on public.sz_bookings(player_id,created_at desc);
create index sz_booked_slot on public.sz_bookings(slot_id);
-- Publish only a revision marker. Re-fetching applies RLS even for removals.
create table public.sz_feed_revision (
  id smallint primary key check(id=1), revision bigint not null default 0
);
insert into public.sz_feed_revision(id) values (1);
do $$
declare t text;
begin
  foreach t in array array['sz_profiles','sz_venues','sz_slots','sz_bookings','sz_favorites','sz_feed_revision'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop;
end $$;
grant insert(display_name,area),update(display_name,area),delete on public.sz_profiles to authenticated;
grant insert(name,sport,area,address,hourly_inr,cover_path,published),
      update(name,sport,area,address,hourly_inr,cover_path,published) on public.sz_venues to authenticated;
grant insert(venue_id),delete on public.sz_favorites to authenticated;
grant insert(venue_id,starts_at) on public.sz_slots to authenticated;

create policy own_profile on public.sz_profiles for all to authenticated
  using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy read_venue on public.sz_venues for select to authenticated
  using(published or owner_id=(select auth.uid()));
create policy add_venue on public.sz_venues for insert to authenticated
  with check(owner_id=(select auth.uid()));
create policy edit_venue on public.sz_venues for update to authenticated
  using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy own_favorites on public.sz_favorites for all to authenticated
  using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and
  exists(select 1 from public.sz_venues v where v.id=venue_id and v.published));
create policy read_slot on public.sz_slots for select to authenticated
  using(exists(select 1 from public.sz_venues v where v.id=venue_id and
    (v.owner_id=(select auth.uid()) or (v.published and starts_at>now())))
    or exists(select 1 from public.sz_bookings b where b.slot_id=sz_slots.id and b.player_id=(select auth.uid())));
create policy add_slot on public.sz_slots for insert to authenticated
  with check(starts_at>now() and starts_at<now()+interval '366 days' and
    exists(select 1 from public.sz_venues v where v.id=venue_id and v.owner_id=(select auth.uid())));
-- Retain slot IDs referenced by past cancellations. Owners cannot reopen a booked slot.
create function public.sz_set_open(p_slot uuid, p_open boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.sz_slots s join public.sz_venues v on s.venue_id=v.id
    where s.id=p_slot and v.owner_id=auth.uid() and s.starts_at>clock_timestamp() for update of s;
  if not found or exists(select 1 from public.sz_bookings where slot_id=p_slot and cancelled_at is null)
    then raise exception 'Cannot change slot'; end if;
  update public.sz_slots set available=p_open where id=p_slot;
end $$;
revoke all on function public.sz_set_open(uuid,boolean) from public,anon;
grant execute on function public.sz_set_open(uuid,boolean) to authenticated;
-- The helper avoids recursive policies between slots and bookings.
create function sz_internal.mine(p_slot uuid) returns boolean language sql stable
security definer set search_path='' as $$
  select exists(select 1 from public.sz_slots s join public.sz_venues v on v.id=s.venue_id
    where s.id=p_slot and v.owner_id=auth.uid())
$$;
revoke all on function sz_internal.mine(uuid) from public,anon;
grant usage on schema sz_internal to authenticated;
grant execute on function sz_internal.mine(uuid) to authenticated;
create policy read_reservation on public.sz_bookings for select to authenticated
  using(player_id=(select auth.uid()) or sz_internal.mine(slot_id));
create policy read_revision on public.sz_feed_revision for select to authenticated using(true);

create function sz_internal.touch_venue() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    if old.published then update public.sz_feed_revision set revision=revision+1 where id=1; end if;
    return old;
  end if;
  new.updated_at:=clock_timestamp();
  if new.published or (tg_op='UPDATE' and old.published) then
    update public.sz_feed_revision set revision=revision+1 where id=1;
  end if;
  return new;
end $$;
revoke all on function sz_internal.touch_venue() from public,anon,authenticated;
create trigger sz_change before insert or update or delete on public.sz_venues
  for each row execute function sz_internal.touch_venue();

-- Price is a concurrency check only. Authoritative amount comes from the locked venue.
create function public.sz_reserve(p_slot uuid,p_expected_inr integer) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid; price integer; actor uuid:=auth.uid();
begin
  select v.hourly_inr into price from public.sz_slots s join public.sz_venues v on v.id=s.venue_id
  where s.id=p_slot and s.available and v.published and v.owner_id<>actor
    and s.starts_at>clock_timestamp() for update of s for share of v;
  if price is null or price is distinct from p_expected_inr then raise exception 'Slot or price changed'; end if;
  update public.sz_slots set available=false where id=p_slot;
  insert into public.sz_bookings(slot_id,player_id,amount_inr) values(p_slot,actor,price) returning id into result;
  return result;
end $$;
create function public.sz_cancel(p_booking uuid) returns void
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  select s.id into target from public.sz_bookings b join public.sz_slots s on s.id=b.slot_id
  where b.id=p_booking and b.player_id=auth.uid() and b.cancelled_at is null and s.starts_at>clock_timestamp()
  for update of s,b;
  if target is null then raise exception 'Cannot cancel'; end if;
  update public.sz_bookings set cancelled_at=clock_timestamp() where id=p_booking;
  update public.sz_slots set available=true where id=target;
end $$;
revoke all on function public.sz_reserve(uuid,integer),public.sz_cancel(uuid) from public,anon;
grant execute on function public.sz_reserve(uuid,integer),public.sz_cancel(uuid) to authenticated;

-- User media stays private. Venue covers are intentionally public marketing assets.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('sz-user-media','sz-user-media',false,5242880,array['image/jpeg','image/png','image/webp']),
 ('sz-covers','sz-covers',true,5242880,array['image/jpeg','image/png','image/webp']);
create policy sz_media on storage.objects for all to authenticated
 using(bucket_id in ('sz-user-media','sz-covers') and (storage.foldername(name))[1]=(select auth.uid())::text)
 with check(bucket_id in ('sz-user-media','sz-covers') and (storage.foldername(name))[1]=(select auth.uid())::text);
alter publication supabase_realtime add table public.sz_feed_revision;
commit;
