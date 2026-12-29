begin;
create schema if not exists sz_internal;
revoke all on schema sz_internal from public,anon,authenticated;
do $$ begin
 create type public.skill_level as enum ('not_rated','beginner','intermediate','advanced','expert');
exception when duplicate_object then null; end $$;
do $$ begin
 create type public.confidence_label as enum ('provisional','developing','established');
exception when duplicate_object then null; end $$;
do $$ begin
 create type public.peer_grade as enum ('needs_improvement','good','excellent');
exception when duplicate_object then null; end $$;
do $$ begin
 create type public.punctuality as enum ('on_time','late','not_enough_info');
exception when duplicate_object then null; end $$;
do $$ begin
 create type public.booking_status as enum ('scheduled','completed','cancelled');
exception when duplicate_object then null; end $$;

create table if not exists public.users(
 user_id uuid primary key references auth.users, display_name text not null default 'Player',
 avatar_storage_path text check(split_part(avatar_storage_path,'/',1)=user_id::text),
 public_profile_setting boolean not null default true, created_at timestamptz default now());
create table if not exists public.player_profiles(
 user_id uuid primary key references public.users, slotzo_player_id text unique not null default ('SZ-'||replace(gen_random_uuid()::text,'-','')),
 total_verified_games int not null default 0,total_playmates int not null default 0,
 playpoints_balance int not null default 0 check(playpoints_balance>=0),
 play_xp_total int not null default 0 check(play_xp_total>=0),current_level int not null default 1 check(current_level between 1 and 10));
create table if not exists public.player_sport_stats(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.users,sport_id text not null,
 games_played int not null default 0, skill_level skill_level default 'not_rated',skill_score numeric,
 rating_count int default 0,confidence_label confidence_label default 'provisional',updated_at timestamptz default now(),unique(user_id,sport_id));
create table if not exists public.bookings(
 booking_id uuid primary key default gen_random_uuid(),source_key text unique,venue_id text not null,sport_id text not null,
 participant_user_ids uuid[] not null,status booking_status not null default 'scheduled',completed_at timestamptz,
 attendance_verified boolean not null default false,rewarded_at timestamptz);
create table if not exists public.attendance(
 booking_id uuid references bookings,user_id uuid references public.users,attendance_verified boolean not null default false,
 sportsmanship_verified boolean not null default false,primary key(booking_id,user_id));
create index if not exists attendance_by_player on attendance(user_id,booking_id) where attendance_verified;
create table if not exists public.peer_ratings(
 rating_id uuid primary key default gen_random_uuid(),booking_id uuid not null references bookings,rater_id uuid not null references public.users,
 ratee_id uuid not null references public.users,sport_id text not null,skill int not null check(skill between 1 and 4),
 teamwork peer_grade not null,fair_play peer_grade not null,punctuality punctuality not null,private_tags text[] default '{}',
 created_at timestamptz default now(),moderation_status text default 'approved' check(moderation_status in ('approved','flagged','rejected')),
 check(rater_id<>ratee_id),unique(booking_id,rater_id,ratee_id));
create index if not exists ratings_by_target on peer_ratings(ratee_id,sport_id,created_at);
create table if not exists badges(
 badge_id text primary key,name text not null,category text check(category in ('games_played','regular_booking','performance','peer_rating','community','multi_sport')),
 icon_key text,description text,criteria_config jsonb,tier text check(tier in ('bronze','silver','gold','platinum')));
create table if not exists user_badges(user_id uuid references public.users,badge_id text references badges,tier text,
 progress int,earned_at timestamptz,primary key(user_id,badge_id));
create table if not exists squads(squad_id uuid primary key default gen_random_uuid(),name text not null,sport_id text,locality text,
 cover_storage_path text,description text,visibility text not null default 'private' check(visibility in ('public','private')));
create table if not exists squad_members(squad_id uuid references squads,user_id uuid references public.users,
 role text not null check(role in ('owner','admin','captain','member')),join_status text not null check(join_status in ('invited','joined','pending','left')),primary key(squad_id,user_id));
create index if not exists membership_player on squad_members(user_id);
create table if not exists leaderboard_snapshots(snapshot_id uuid primary key default gen_random_uuid(),
 scope text check(scope in ('sport','area','city','friends','squad')),sport_id text,locality text,
 period text check(period in ('weekly','monthly','all_time')),scoring_version int,ranked_entries jsonb,created_at timestamptz default now());
create table if not exists gamification_config(key text primary key,value jsonb not null);
insert into gamification_config values
 ('rules','{"thresholds":[0,100,250,500,800,1200,1700,2300,3000,4000],"levels":["Newcomer","Starter","Regular","Active","Competitor","Advanced","Expert","Elite","Champion","Legend"],"hours":72,"weekly":3,"session":10,"first":25,"goal":20,"recognition":5,"points":1}'),
 ('criteria','{"debut":1,"regular":10,"versatile":2}') on conflict do nothing;
insert into badges values
 ('debut','First whistle','games_played','star','Complete a game','{"metric":"games"}','bronze'),
 ('regular','Court regular','games_played','medal','Reach the game milestone','{"metric":"games"}','silver'),
 ('versatile','All-rounder','multi_sport','ball','Play multiple sports','{"metric":"sports"}','gold') on conflict do nothing;

create or replace function sz_internal.enrol() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into public.users(user_id) values(new.id) on conflict do nothing;
 insert into player_profiles(user_id) values(new.id) on conflict do nothing;
 return new;
end $$;
create or replace trigger enrol_player after insert on auth.users for each row execute function sz_internal.enrol();
insert into public.users(user_id) select id from auth.users on conflict do nothing;
insert into player_profiles(user_id) select user_id from public.users on conflict do nothing;

create or replace function sz_internal.ledger() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare delta int;
begin
 if tg_op <> 'INSERT' then raise exception 'Immutable ledger'; end if;
 delta:=case new.type when 'award' then new.amount else -new.amount end;
 if tg_table_name='xp_transactions' then
 update player_profiles set play_xp_total=play_xp_total+delta,current_level=(
 select count(*) from gamification_config c,jsonb_array_elements_text(c.value->'thresholds') t(n)
 where c.key='rules' and n::int<=play_xp_total+delta) where user_id=new.user_id;
 else update player_profiles set playpoints_balance=playpoints_balance+delta where user_id=new.user_id;
 end if;
 return new;
end $$;
do $$ declare tab text; begin
 foreach tab in array array['xp_transactions','point_transactions'] loop
 execute format('create table if not exists public.%I(transaction_id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.users,amount int not null check(amount>0),type text not null check(type in (''award'',''reversal'')),
 reason text not null,source_booking_id uuid not null references bookings,created_at timestamptz default now(),unique(user_id,type,reason,source_booking_id))',tab);
 execute format('create or replace trigger apply_entry after insert or update or delete on public.%I for each row execute function sz_internal.ledger()',tab);
 end loop;
end $$;
create unique index if not exists one_bonus on xp_transactions(user_id,reason) where type='award' and reason<>'session';

create or replace function complete_booking_rewards(booking_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare b bookings; p uuid; rules jsonb; wk date; games int;
begin
 select * into strict b from bookings x where x.booking_id=$1 for update;
 if b.rewarded_at is not null then return; end if;
 if b.status<>'completed' or not b.attendance_verified or b.completed_at is null or b.completed_at>now()
 or not exists(select from attendance a where a.booking_id=$1 and a.attendance_verified)
 or exists(select from attendance a where a.booking_id=$1 and a.attendance_verified and not coalesce(a.user_id=any(b.participant_user_ids),false))
 then raise exception 'Verified completion required'; end if;
 select value into rules from gamification_config where key='rules';
 wk:=date_trunc('week',b.completed_at at time zone 'Asia/Kolkata')::date;
 update bookings x set rewarded_at=now() where x.booking_id=$1;
 for p in select user_id from attendance a where a.booking_id=$1 and a.attendance_verified order by user_id loop
 perform 1 from player_profiles where user_id=p for update;
 insert into player_sport_stats(user_id,sport_id,games_played) values(p,b.sport_id,1)
 on conflict(user_id,sport_id) do update set games_played=player_sport_stats.games_played+1,updated_at=now();
 update player_profiles set total_verified_games=total_verified_games+1,total_playmates=(
 select count(distinct t.user_id) from attendance a join attendance t on t.booking_id=a.booking_id join bookings x on x.booking_id=a.booking_id
 where a.user_id=p and t.user_id<>p and a.attendance_verified and t.attendance_verified and x.rewarded_at is not null)
 where user_id=p returning total_verified_games into games;
 insert into xp_transactions(user_id,type,source_booking_id,reason,amount)
 select p,'award',$1,reason,(rules->>k)::int from (values
 ('session','session',true),('first:'||b.sport_id,'first',true),
 ('goal:'||wk,'goal',(select count(*) from attendance a join bookings x on x.booking_id=a.booking_id where a.user_id=p and a.attendance_verified and x.rewarded_at is not null and (x.completed_at at time zone 'Asia/Kolkata')::date between wk and wk+6)>=(rules->>'weekly')::int),
 ('recognition:'||wk,'recognition',(select sportsmanship_verified from attendance a where a.booking_id=$1 and user_id=p))) v(reason,k,eligible)
 where eligible and (rules->>k)::int>0 on conflict do nothing;
 if (rules->>'points')::int>0 then
 insert into point_transactions(user_id,type,source_booking_id,reason,amount) values(p,'award',$1,'participation',(rules->>'points')::int);
 end if;
 insert into user_badges(user_id,badge_id,tier,progress,earned_at)
 select p,badge_id,tier,n,case when n>=target then now() end from (
 select badge_id,tier,case criteria_config->>'metric' when 'sports' then (select count(*) from player_sport_stats where user_id=p) else games end n,
 (value->>badge_id)::int target from badges cross join gamification_config where key='criteria' and value ? badge_id) q
 on conflict(user_id,badge_id) do update set progress=excluded.progress,earned_at=coalesce(user_badges.earned_at,excluded.earned_at);
 end loop;
end $$;
revoke all on function complete_booking_rewards(uuid) from public,authenticated,anon;
create or replace function submit_peer_rating(p_booking uuid,p_ratee uuid,p_skill int,p_teamwork peer_grade,p_fair_play peer_grade,p_punctuality punctuality,p_private_tags text[] default '{}',p_sender uuid default auth.uid())
returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare me uuid:=auth.uid(); b bookings; flag boolean; n int; score numeric;
begin
 select * into b from bookings where booking_id=p_booking and rewarded_at is not null and status='completed';
 if me is distinct from p_sender then raise exception 'Session changed'; end if;
 if not found or me is null or p_ratee=me or
 (select count(*) from attendance where booking_id=p_booking and attendance_verified and user_id in (me,p_ratee))<>2 then return 'ineligible'; end if;
 perform 1 from player_profiles where user_id in (me,p_ratee) order by user_id for update;
 if exists(select from peer_ratings where booking_id=p_booking and rater_id=me and ratee_id=p_ratee) then return 'duplicate'; end if;
 if now()>b.completed_at+make_interval(hours=>(select (value->>'hours')::int from gamification_config where key='rules')) then return 'expired'; end if;
 select count(*)>=3 into flag from peer_ratings where rater_id=p_ratee and ratee_id=me and skill=4 and created_at>now()-interval '30 days' and p_skill=4;
 insert into peer_ratings(booking_id,rater_id,ratee_id,sport_id,skill,teamwork,fair_play,punctuality,private_tags,moderation_status)
 values(p_booking,me,p_ratee,b.sport_id,p_skill,p_teamwork,p_fair_play,p_punctuality,p_private_tags,case when flag then 'flagged' else 'approved' end);
 select count(*),round((5+sum(skill*w))/(2+sum(w)),2) into n,score from (
 select skill,exp(-extract(epoch from now()-created_at)/7776000) w from peer_ratings
 where ratee_id=p_ratee and sport_id=b.sport_id and moderation_status='approved') r;
 update player_sport_stats set rating_count=n,skill_score=score,updated_at=now(),
 skill_level=(case when n=0 then 'not_rated' when score<1.5 then 'beginner' when score<2.5 then 'intermediate' when score<3.5 then 'advanced' else 'expert' end)::skill_level,
 confidence_label=(case when n<3 then 'provisional' when n<10 then 'developing' else 'established' end)::confidence_label
 where user_id=p_ratee and sport_id=b.sport_id;
 return 'received';
end $$;

do $$ declare tab text; begin
 foreach tab in array array['users','player_profiles','player_sport_stats','attendance','bookings','peer_ratings','badges','user_badges','squads','squad_members','leaderboard_snapshots','xp_transactions','point_transactions','gamification_config'] loop
 execute format('alter table public.%I enable row level security',tab);
 execute format('revoke all on public.%I from public,anon,authenticated',tab);
 execute format('drop policy if exists player_read on public.%I',tab);
 end loop;
 foreach tab in array array['player_sport_stats'] loop
 execute format('create policy player_read on public.%I for select to authenticated using (exists(select from public.users u where u.user_id=%I.user_id))',tab,tab);
 end loop;
 foreach tab in array array['xp_transactions','point_transactions','squad_members','player_profiles','user_badges'] loop
 execute format('create policy player_read on public.%I for select to authenticated using (user_id=auth.uid())',tab);
 end loop;
 foreach tab in array array['user_badges','player_profiles','squad_members'] loop
 if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=tab) then
 execute format('alter publication supabase_realtime add table public.%I',tab); end if;
 end loop;
end $$;
create policy player_read on public.users for select to authenticated using(public_profile_setting or user_id=auth.uid());
drop policy if exists player_edit on public.users;
create policy player_edit on public.users for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant update(display_name,avatar_storage_path,public_profile_setting) on public.users to authenticated;
create policy player_read on badges for select to authenticated using(true);
create policy player_read on squads for select to authenticated using(visibility='public' or exists(select from squad_members m where m.squad_id=squads.squad_id and join_status in ('joined','invited')));
grant select on public.users,player_profiles,player_sport_stats,user_badges,badges,squads,squad_members,xp_transactions,point_transactions to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
select k,k,false,5242880,array['image/jpeg','image/png','image/webp'] from unnest(array['avatars','squad-covers']) k
where not exists(select from storage.buckets where id=k);
drop policy if exists player_media on storage.objects;
create policy player_media on storage.objects for all to authenticated using(
 (bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text)
 or (bucket_id='squad-covers' and exists(select from squad_members where squad_id::text=(storage.foldername(name))[1] and role in ('owner','admin') and join_status='joined')));
drop policy if exists player_media_read on storage.objects;
create policy player_media_read on storage.objects for select to authenticated using(
 (bucket_id='avatars' and exists(select from public.users u where u.avatar_storage_path=storage.objects.name))
 or (bucket_id='squad-covers' and exists(select from squads s where s.cover_storage_path=storage.objects.name and s.squad_id::text=(storage.foldername(storage.objects.name))[1])));

-- A caller-bound snapshot avoids leaking raw ratings or stale private leaderboard entries.
create or replace function play_id(p_user uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
select jsonb_build_object('user_id',p.user_id,'display_name',u.display_name,'avatar_storage_path',u.avatar_storage_path,
 'slotzo_player_id',p.slotzo_player_id,'total_verified_games',total_verified_games,'total_playmates',total_playmates,
 'playpoints_balance',playpoints_balance,'play_xp_total',play_xp_total,'current_level',current_level,
 'level_name',c.value->'levels'->>(current_level-1),'next_level',c.value->'thresholds'->current_level,
 'rows',coalesce((select jsonb_agg(to_jsonb(r) order by section,ord,title) from (
 select 'Overview' section,'PlayCred' title,case when count(*)<3 then 'Awaiting three ratings' else
 format('%s%% positive fair play · %s%% positive teamwork · %s on time',round(100*avg((fair_play!='needs_improvement')::int)),round(100*avg((teamwork!='needs_improvement')::int)),count(*) filter(where punctuality='on_time')) end detail,
 null::uuid booking_id,null::uuid ratee_id,0::bigint ord from peer_ratings where ratee_id=p_user and moderation_status='approved'
 union all select 'Sports',sport_id,concat_ws(' · ',games_played||' games',skill_level,skill_score,confidence_label),null,null,0 from player_sport_stats where user_id=p_user
 union all select 'Badges',name,case when earned_at is null then 'Progress '||progress else 'Earned · '||ub.tier end,null,null,0 from badges join user_badges ub using(badge_id) where user_id=p_user
 union all select 'PlayRank',rank() over(order by total_verified_games desc)||'. '||display_name,total_verified_games||' verified games',null,null,-total_verified_games from player_profiles join public.users using(user_id) where public_profile_setting and total_verified_games>0
 union all select 'Squads',name,concat_ws(' · ',sport_id,locality,role,join_status,description),null,null,0 from squads join squad_members using(squad_id) where user_id=p_user and join_status in ('joined','invited')
 union all select 'Activity',reason,amount||' XP · '||type,null,null,-extract(epoch from created_at)::bigint from xp_transactions where user_id=p_user
 union all select 'Activity',reason,amount||' PlayPoints · '||type,null,null,-extract(epoch from created_at)::bigint from point_transactions where user_id=p_user
 union all select 'Overview','Rate '||case when t.public_profile_setting then t.display_name else 'Playmate' end,b.sport_id||' · '||b.completed_at::date,b.booking_id,a.user_id,1
 from attendance a join bookings b using(booking_id) join public.users t on t.user_id=a.user_id
 where a.attendance_verified and a.user_id<>p_user and b.rewarded_at is not null and b.status='completed'
 and b.completed_at>=now()-make_interval(hours=>(c.value->>'hours')::int)
 and exists(select from attendance m where m.booking_id=b.booking_id and m.user_id=p_user and m.attendance_verified)
 and not exists(select from peer_ratings v where v.booking_id=b.booking_id and v.rater_id=p_user and v.ratee_id=a.user_id)
 ) r),'[]')) from player_profiles p join public.users u using(user_id) cross join gamification_config c
 where c.key='rules' and p.user_id=p_user and auth.uid()=p_user
$$;
revoke all on function play_id(uuid),submit_peer_rating(uuid,uuid,int,peer_grade,peer_grade,punctuality,text[],uuid) from public,anon;
grant execute on function play_id(uuid),submit_peer_rating(uuid,uuid,int,peer_grade,peer_grade,punctuality,text[],uuid) to authenticated;

-- Trusted operations only. Never infer an identity link from a display name or email.
create table if not exists sz_internal.account_links(
 account uuid primary key,user_id uuid unique not null references public.users);
alter table sz_internal.account_links enable row level security;
create or replace function sz_internal.record_game(source text, venue text, sport text, finished timestamptz,
 roster uuid[], present uuid[], recognized uuid[] default '{}') returns uuid
language plpgsql set search_path=public,pg_temp as $$
declare game uuid;
begin
 if source is null or coalesce(cardinality(present),0)=0 or not coalesce(present <@ roster,false)
 or not coalesce(recognized <@ present,false) then raise exception 'Invalid roster'; end if;
 insert into bookings(source_key,venue_id,sport_id,participant_user_ids,status,completed_at,attendance_verified)
 values(source,venue,sport,roster,'completed',finished,true) on conflict(source_key) do nothing returning booking_id into game;
 if game is null then
 select booking_id into strict game from bookings where source_key=source and rewarded_at is not null;
 return game;
 end if;
 insert into attendance select distinct game,p,p=any(present),p=any(recognized) from unnest(roster) p;
 perform complete_booking_rewards(game);
 return game;
end $$;

create or replace function sz_internal.verify_native(reservation uuid, guests uuid[], present uuid[], recognized uuid[] default '{}')
returns uuid language plpgsql set search_path=public,pg_temp as $$
declare r record;
begin
 select b.player_id,s.venue_id,v.sport,s.starts_at into strict r from public.sz_bookings b
 join public.sz_slots s on s.id=b.slot_id join public.sz_venues v on v.id=s.venue_id
 where b.id=reservation and b.cancelled_at is null for update of b;
 return sz_internal.record_game('native:'||reservation,r.venue_id::text,r.sport,r.starts_at+interval '1 hour',
 array_prepend(r.player_id,guests),present,recognized);
end $$;

create or replace function sz_internal.verify_calendar(v_id uuid,d date,h int,guests uuid[],present uuid[],recognized uuid[] default '{}')
returns uuid language plpgsql set search_path=public,pg_temp as $$
declare r record;
begin
 select l.user_id,v.sport into strict r from slotzo_private.calendar c
 join slotzo_private.venues v on v.id=c.venue join sz_internal.account_links l on l.account=c.player
 where c.venue=v_id and c.day=d and c.hour=h for update of c;
 return sz_internal.record_game('calendar:'||v_id||':'||to_char(d,'YYYYMMDD')||':'||h,v_id::text,r.sport,
 ((d+make_time(h,0,0)) at time zone 'Asia/Kolkata')+interval '1 hour',array_prepend(r.user_id,guests),present,recognized);
end $$;
commit;
