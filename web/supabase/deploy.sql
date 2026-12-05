-- OneTRIP cloud setup: paste into Supabase SQL Editor and run once.
-- Combines migrations 0001_init, 0002_security, 0003_bilingual. Demo seed intentionally NOT included.

-- OneTRIP schema. Every table belongs to a trip; row-level security allows only members of that trip.
-- Money is stored as integer minor units (cents) in the trip's base currency.

create extension if not exists "pgcrypto";

-- ---------- enums ----------
create type member_role as enum ('owner', 'admin', 'traveller', 'viewer');
create type item_status as enum ('idea', 'proposed', 'voting', 'confirmed', 'cancelled', 'completed');
create type booking_state as enum ('none', 'needed', 'booked');
create type decision_status as enum ('open', 'almost', 'confirmed');
create type reaction as enum ('love', 'good', 'maybe', 'no');
create type split_type as enum ('equal', 'amounts', 'percent', 'shares', 'itemised');
create type place_type as enum ('hotel', 'restaurant', 'activity', 'transport', 'shopping', 'saved');

-- ---------- profiles ----------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  initials text not null,
  color text not null default '#0F766E',
  locale text not null default 'en',
  reporting_currency text,
  created_at timestamptz not null default now()
);

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare n text;
begin
  n := coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1));
  insert into profiles (id, name, initials) values (new.id, n, upper(left(n, 2)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ---------- trips & members ----------
create table trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  destination text not null,
  emoji text not null default '🧳',
  start_date date not null,
  end_date date not null,
  base_currency text not null default 'AUD',
  home_currency text not null default 'HKD',
  budget_minor bigint,                       -- in home currency minor units
  budget_categories jsonb not null default '{}'::jsonb,  -- {"Food": 650000, ...} minor units of home currency
  styles text[] not null default '{}',
  invite_code text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8)),
  cover_url text,
  status text not null default 'active',
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table trip_members (
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role member_role not null default 'traveller',
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index on trip_members (user_id);

create table trip_days (
  trip_id uuid not null references trips(id) on delete cascade,
  day int not null,
  theme text,
  stay text,
  drive text,
  banner_url text,
  caption text,
  rule text,
  primary key (trip_id, day)
);

-- ---------- places ----------
create table places (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  name text not null,
  type place_type not null default 'activity',
  area text,
  address text,
  lat double precision,
  lng double precision,
  map_x real, map_y real,                    -- schematic map position (prototype-style map)
  rating real,
  price_level text,
  est_pp_minor int,
  hours text,
  emoji text not null default '📍',
  photo_url text,
  from_hotel_min int,
  saved boolean not null default false,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on places (trip_id);

-- ---------- bookings & documents ----------
create table documents (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  name text not null,
  category text not null default 'Other',   -- Flights, Hotels, Transport, Activities, Insurance, Receipts, Other
  storage_path text,
  size_bytes bigint,
  linked_type text,                          -- booking | expense | item | place
  linked_id uuid,
  added_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on documents (trip_id);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  type text not null default 'activity',     -- flight | hotel | activity | transport
  title text not null,
  reference text,
  provider text,
  date date,
  status text not null default 'confirmed',  -- confirmed | pending
  cost_minor bigint,
  paid_minor bigint,
  cost_home_minor bigint,                    -- for things paid before the trip in home currency
  details jsonb not null default '{}'::jsonb,
  document_id uuid references documents(id) on delete set null,
  note text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on bookings (trip_id);

-- ---------- decisions ----------
create table decisions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  title text not null,
  question text,
  status decision_status not null default 'open',
  deadline date,
  day int,
  slot time,
  category text not null default 'Food',
  confirmed_option_id uuid,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on decisions (trip_id);

create table decision_options (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references decisions(id) on delete cascade,
  trip_id uuid not null references trips(id) on delete cascade,
  place_id uuid references places(id) on delete set null,
  label text,
  sub text,
  est_pp_minor int not null default 0,
  sort int not null default 0
);
create index on decision_options (decision_id);
alter table decisions add constraint decisions_confirmed_fk foreign key (confirmed_option_id) references decision_options(id) on delete set null;

create table votes (
  option_id uuid not null references decision_options(id) on delete cascade,
  decision_id uuid not null references decisions(id) on delete cascade,
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  reaction reaction not null,
  created_at timestamptz not null default now(),
  primary key (option_id, user_id)
);
create index on votes (decision_id);

-- ---------- itinerary ----------
create table itinerary_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  day int not null,
  start_time time not null,
  end_time time,
  title text not null,
  place_id uuid references places(id) on delete set null,
  emoji text not null default '📍',
  category text not null default 'activity', -- food | activity | transport | stay | shopping | free
  status item_status not null default 'proposed',
  booking booking_state not null default 'none',
  booking_id uuid references bookings(id) on delete set null,
  decision_id uuid references decisions(id) on delete set null,
  cost_minor bigint,
  travel_min int,
  address text,
  note text,
  flag text,
  photo_url text,
  participant_ids uuid[] not null default '{}',
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on itinerary_items (trip_id, day, start_time);

-- ---------- money ----------
create table receipts (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  merchant text,
  date date,
  subtotal_minor bigint,
  tax_minor bigint not null default 0,
  gst_included_minor bigint,
  total_minor bigint,
  currency text not null,
  image_path text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references receipts(id) on delete cascade,
  trip_id uuid not null references trips(id) on delete cascade,
  name text not null,
  amount_minor bigint not null,
  user_ids uuid[] not null default '{}',
  sort int not null default 0
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  merchant text not null,
  place_id uuid references places(id) on delete set null,
  item_id uuid references itinerary_items(id) on delete set null,
  booking_id uuid references bookings(id) on delete set null,
  receipt_id uuid references receipts(id) on delete set null,
  document_id uuid references documents(id) on delete set null,
  category text not null default 'Other',
  amount_minor bigint not null,              -- as paid, in `currency`
  currency text not null,
  base_minor bigint not null,                -- converted to the trip base currency at `rate`
  rate numeric(14,6) not null default 1,     -- base units per 1 unit of `currency`, snapshot at entry
  date date not null,
  time time,
  payer_id uuid not null references profiles(id),
  split split_type not null default 'equal',
  note text,
  emoji text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on expenses (trip_id, date);

create table expense_shares (
  expense_id uuid not null references expenses(id) on delete cascade,
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  share_minor bigint not null,
  primary key (expense_id, user_id)
);
create index on expense_shares (trip_id, user_id);

create table settlements (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  from_user uuid not null references profiles(id),
  to_user uuid not null references profiles(id),
  amount_minor bigint not null,
  date date not null default current_date,
  note text,
  status text not null default 'paid',
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on settlements (trip_id);

-- ---------- activity, notifications, notes ----------
create table activity_log (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid references profiles(id),
  text text not null,
  created_at timestamptz not null default now()
);
create index on activity_log (trip_id, created_at desc);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  icon text,
  text text not null,
  link jsonb,
  read_by uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index on notifications (trip_id, created_at desc);

create table notes (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid references profiles(id),
  item_id uuid references itinerary_items(id) on delete cascade,
  text text not null,
  created_at timestamptz not null default now()
);

-- ---------- helpers ----------
create or replace function is_trip_member(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from trip_members where trip_id = t and user_id = auth.uid());
$$;

create or replace function trip_role(t uuid) returns member_role language sql stable security definer set search_path = public as $$
  select role from trip_members where trip_id = t and user_id = auth.uid();
$$;

create or replace function can_edit(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(trip_role(t) in ('owner', 'admin', 'traveller'), false);
$$;

create or replace function can_manage(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(trip_role(t) in ('owner', 'admin'), false);
$$;

-- Create a trip and make the caller its owner in one step.
create or replace function create_trip(p_name text, p_destination text, p_emoji text, p_start date, p_end date, p_base text, p_home text, p_budget_minor bigint, p_styles text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into trips (name, destination, emoji, start_date, end_date, base_currency, home_currency, budget_minor, styles, created_by)
  values (p_name, p_destination, coalesce(p_emoji, '🧳'), p_start, p_end, p_base, p_home, p_budget_minor, coalesce(p_styles, '{}'), auth.uid()) returning id into tid;
  insert into trip_members (trip_id, user_id, role) values (tid, auth.uid(), 'owner');
  insert into activity_log (trip_id, user_id, text) values (tid, auth.uid(), 'Created the trip.');
  return tid;
end $$;

-- Join by invite code. Returns the trip id.
create or replace function join_trip(p_code text) returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into tid from trips where invite_code = upper(replace(p_code, '-', ''));
  if tid is null then raise exception 'unknown code'; end if;
  insert into trip_members (trip_id, user_id, role) values (tid, auth.uid(), 'traveller') on conflict do nothing;
  insert into activity_log (trip_id, user_id, text) values (tid, auth.uid(), 'Joined the trip.');
  return tid;
end $$;

-- Preview a trip by code without joining (name, dates, member count). Safe to expose.
create or replace function preview_trip(p_code text) returns table (id uuid, name text, destination text, emoji text, start_date date, end_date date, members int, plans int)
language sql security definer set search_path = public as $$
  select t.id, t.name, t.destination, t.emoji, t.start_date, t.end_date,
    (select count(*)::int from trip_members m where m.trip_id = t.id),
    (select count(*)::int from itinerary_items i where i.trip_id = t.id)
  from trips t where t.invite_code = upper(replace(p_code, '-', ''));
$$;

-- ---------- row-level security ----------
alter table profiles enable row level security;
create policy "profiles: read members of shared trips" on profiles for select using (
  id = auth.uid() or exists (select 1 from trip_members a join trip_members b on a.trip_id = b.trip_id where a.user_id = auth.uid() and b.user_id = profiles.id)
);
create policy "profiles: update own" on profiles for update using (id = auth.uid());

alter table trips enable row level security;
create policy "trips: members read" on trips for select using (is_trip_member(id));
create policy "trips: managers update" on trips for update using (can_manage(id));
create policy "trips: owner delete" on trips for delete using (trip_role(id) = 'owner');

alter table trip_members enable row level security;
create policy "members: members read" on trip_members for select using (is_trip_member(trip_id));
create policy "members: managers change" on trip_members for update using (can_manage(trip_id));
create policy "members: managers remove or self leave" on trip_members for delete using (can_manage(trip_id) or user_id = auth.uid());

-- Generic policies for trip-scoped tables
do $$
declare t text;
begin
  foreach t in array array['trip_days','places','documents','bookings','decisions','decision_options','itinerary_items','receipts','receipt_items','expenses','expense_shares','settlements','activity_log','notifications','notes']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "%s: members read" on %I for select using (is_trip_member(trip_id))', t, t);
    execute format('create policy "%s: editors insert" on %I for insert with check (can_edit(trip_id))', t, t);
    execute format('create policy "%s: editors update" on %I for update using (can_edit(trip_id))', t, t);
    execute format('create policy "%s: editors delete" on %I for delete using (can_edit(trip_id))', t, t);
  end loop;
end $$;

-- Bookings: only admins/owners may change them (traveller role cannot, matching the permissions grid)
drop policy "bookings: editors insert" on bookings; drop policy "bookings: editors update" on bookings; drop policy "bookings: editors delete" on bookings;
create policy "bookings: managers insert" on bookings for insert with check (can_manage(trip_id));
create policy "bookings: managers update" on bookings for update using (can_manage(trip_id));
create policy "bookings: managers delete" on bookings for delete using (can_manage(trip_id));

-- Votes: every member including viewers may vote, only for themselves
alter table votes enable row level security;
create policy "votes: members read" on votes for select using (is_trip_member(trip_id));
create policy "votes: self insert" on votes for insert with check (is_trip_member(trip_id) and user_id = auth.uid());
create policy "votes: self update" on votes for update using (user_id = auth.uid());
create policy "votes: self delete" on votes for delete using (user_id = auth.uid());

-- Realtime
alter publication supabase_realtime add table itinerary_items, decisions, decision_options, votes, expenses, expense_shares, settlements, notifications, activity_log;

-- Storage buckets (private; access via signed URLs)
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false), ('documents', 'documents', false), ('photos', 'photos', true) on conflict do nothing;
create policy "storage: members read receipts" on storage.objects for select using (bucket_id in ('receipts','documents') and is_trip_member((storage.foldername(name))[1]::uuid));
create policy "storage: editors upload receipts" on storage.objects for insert with check (bucket_id in ('receipts','documents','photos') and can_edit((storage.foldername(name))[1]::uuid));
create policy "storage: photos public read" on storage.objects for select using (bucket_id = 'photos');

-- Security hardening (VibeSec review, 12 Sep 2026)

-- 1. Storage: cap file sizes and restrict types. Receipts/documents: images and PDFs only (no SVG — it can carry scripts).
update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'] where id = 'receipts';
update storage.buckets set file_size_limit = 15728640, allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf','text/plain','message/rfc822'] where id = 'documents';
update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['image/jpeg','image/png','image/webp'] where id = 'photos';

-- 2. Roles: only the owner can grant or remove the owner role, and nobody can demote the owner.
drop policy if exists "members: managers change" on trip_members;
create policy "members: managers change" on trip_members for update
  using (can_manage(trip_id) and role <> 'owner')
  with check (can_manage(trip_id) and (role <> 'owner' or trip_role(trip_id) = 'owner'));
drop policy if exists "members: managers remove or self leave" on trip_members;
create policy "members: managers remove or self leave" on trip_members for delete
  using ((can_manage(trip_id) and role <> 'owner') or (user_id = auth.uid() and role <> 'owner'));

-- 3. Referential consistency: a vote must point at an option of the stated decision in the stated trip;
--    an expense share must belong to an expense of the stated trip.
create or replace function check_vote_consistency() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from decision_options o join decisions d on d.id = o.decision_id where o.id = new.option_id and d.id = new.decision_id and d.trip_id = new.trip_id) then
    raise exception 'vote does not match its decision or trip';
  end if;
  return new;
end $$;
drop trigger if exists votes_consistency on votes;
create trigger votes_consistency before insert or update on votes for each row execute function check_vote_consistency();

create or replace function check_share_consistency() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from expenses e where e.id = new.expense_id and e.trip_id = new.trip_id) then raise exception 'share does not match its expense'; end if;
  if not exists (select 1 from trip_members m where m.trip_id = new.trip_id and m.user_id = new.user_id) then raise exception 'share user is not a trip member'; end if;
  return new;
end $$;
drop trigger if exists shares_consistency on expense_shares;
create trigger shares_consistency before insert or update on expense_shares for each row execute function check_share_consistency();

create or replace function check_option_consistency() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from decisions d where d.id = new.decision_id and d.trip_id = new.trip_id) then raise exception 'option does not match its decision'; end if;
  if new.place_id is not null and not exists (select 1 from places p where p.id = new.place_id and p.trip_id = new.trip_id) then raise exception 'option place is not in this trip'; end if;
  return new;
end $$;
drop trigger if exists options_consistency on decision_options;
create trigger options_consistency before insert or update on decision_options for each row execute function check_option_consistency();

-- 4. Profile names: bounded length, no control characters.
alter table profiles add constraint profiles_name_len check (char_length(name) between 1 and 80);
alter table profiles add constraint profiles_initials_len check (char_length(initials) between 1 and 3);
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare n text;
begin
  n := left(regexp_replace(coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)), '[[:cntrl:]]', '', 'g'), 80);
  if n = '' then n := 'Traveller'; end if;
  insert into profiles (id, name, initials) values (new.id, n, upper(left(n, 2)));
  return new;
end $$;

-- 5. Decisions: confirming requires an owner/admin, or every member but one having voted.
create or replace function can_confirm_decision(d uuid) returns boolean language sql stable security definer set search_path = public as $$
  select can_manage(x.trip_id) or (
    (select count(distinct v.user_id) from votes v where v.decision_id = d) >= (select count(*) from trip_members m where m.trip_id = x.trip_id) - 1
  ) from decisions x where x.id = d;
$$;

-- Optional Traditional Chinese variants for trip content. The app shows the variant matching the viewer's language when present.
alter table itinerary_items add column title_zh text, add column note_zh text, add column flag_zh text;
alter table trip_days add column theme_zh text, add column stay_zh text, add column drive_zh text, add column rule_zh text, add column caption_zh text;
alter table places add column name_zh text;
alter table decisions add column title_zh text, add column question_zh text;
alter table decision_options add column label_zh text, add column sub_zh text;

-- 0004_trip_dates
-- Change a trip's dates. Plans keep their calendar dates (day numbers shift with the start date).
-- Days that fall outside the new range are refused unless p_drop is true, in which case their plans are deleted.
-- Returns the number of plans that were outside the new range.
create or replace function update_trip_dates(p_trip uuid, p_start date, p_end date, p_drop boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare v_old_start date; v_delta int; v_count int; v_out int;
begin
  if not can_manage(p_trip) then raise exception 'Only the trip owner or an admin can change the dates'; end if;
  if p_end < p_start then raise exception 'End date is before start date'; end if;
  if p_end - p_start + 1 > 60 then raise exception 'A trip can be at most 60 days'; end if;
  select start_date into v_old_start from trips where id = p_trip for update;
  if v_old_start is null then raise exception 'Trip not found'; end if;
  v_delta := v_old_start - p_start;  -- an earlier start moves every plan to a higher day number
  v_count := p_end - p_start + 1;
  select count(*) into v_out from itinerary_items where trip_id = p_trip and (day + v_delta < 1 or day + v_delta > v_count);
  if v_out > 0 and not p_drop then raise exception 'OUT_OF_RANGE:%', v_out; end if;
  -- remove what falls outside first, then shift (trip_days shifts in two steps so the primary key never collides)
  delete from itinerary_items where trip_id = p_trip and (day + v_delta < 1 or day + v_delta > v_count);
  delete from trip_days where trip_id = p_trip and (day + v_delta < 1 or day + v_delta > v_count);
  update decisions set day = null where trip_id = p_trip and day is not null and (day + v_delta < 1 or day + v_delta > v_count);
  if v_delta <> 0 then
    update trip_days set day = day + v_delta + 100000 where trip_id = p_trip;
    update trip_days set day = day - 100000 where trip_id = p_trip;
    update itinerary_items set day = day + v_delta where trip_id = p_trip;
    update decisions set day = day + v_delta where trip_id = p_trip and day is not null;
  end if;
  update trips set start_date = p_start, end_date = p_end where id = p_trip;
  insert into activity_log (trip_id, user_id, text) values (p_trip, auth.uid(), 'Changed the trip dates to ' || to_char(p_start, 'DD Mon') || ' – ' || to_char(p_end, 'DD Mon YYYY'));
  return v_out;
end $$;
revoke all on function update_trip_dates(uuid, date, date, boolean) from public;
grant execute on function update_trip_dates(uuid, date, date, boolean) to authenticated;

-- 0005 AI helper: daily usage limits (22 Nov 2026)
-- Trip planner: 3 plans and 40 swaps per person per day. Quick add: 50 per trip per day.
create table if not exists ai_usage (
  scope_id uuid not null,              -- the user (plans) or the trip (quick adds)
  kind text not null check (kind in ('plan', 'swap', 'quick')),
  day date not null default current_date,
  count int not null default 0,
  primary key (scope_id, kind, day)
);
alter table ai_usage enable row level security;   -- no policies: only ai_take() touches it

-- Count one AI use; returns false when today's limit is already reached.
create or replace function ai_take(p_kind text, p_trip uuid default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_scope uuid; v_limit int; v_ok boolean;
begin
  if auth.uid() is null then return false; end if;
  if p_kind = 'plan' then v_scope := auth.uid(); v_limit := 3;
  elsif p_kind = 'swap' then v_scope := auth.uid(); v_limit := 40;
  elsif p_kind = 'quick' then
    if p_trip is null or not can_edit(p_trip) then return false; end if;
    v_scope := p_trip; v_limit := 50;
  else return false; end if;
  insert into ai_usage (scope_id, kind, day, count) values (v_scope, p_kind, current_date, 1)
  on conflict (scope_id, kind, day) do update set count = ai_usage.count + 1 where ai_usage.count < v_limit
  returning true into v_ok;
  return coalesce(v_ok, false);
end $$;
revoke all on function ai_take(text, uuid) from public;
revoke execute on function ai_take(text, uuid) from anon;
grant execute on function ai_take(text, uuid) to authenticated;

-- 0006 AI helper: planner days are written in parallel, one call per day (22 Nov 2026).
-- Each day call counts as kind 'day': 70 per person per day (3 plans of up to 21 days, plus retries).
alter table ai_usage drop constraint if exists ai_usage_kind_check;
alter table ai_usage add constraint ai_usage_kind_check check (kind in ('plan', 'day', 'swap', 'quick'));

create or replace function ai_take(p_kind text, p_trip uuid default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_scope uuid; v_limit int; v_ok boolean;
begin
  if auth.uid() is null then return false; end if;
  if p_kind = 'plan' then v_scope := auth.uid(); v_limit := 3;
  elsif p_kind = 'day' then v_scope := auth.uid(); v_limit := 70;
  elsif p_kind = 'swap' then v_scope := auth.uid(); v_limit := 40;
  elsif p_kind = 'quick' then
    if p_trip is null or not can_edit(p_trip) then return false; end if;
    v_scope := p_trip; v_limit := 50;
  else return false; end if;
  insert into ai_usage (scope_id, kind, day, count) values (v_scope, p_kind, current_date, 1)
  on conflict (scope_id, kind, day) do update set count = ai_usage.count + 1 where ai_usage.count < v_limit
  returning true into v_ok;
  return coalesce(v_ok, false);
end $$;
revoke all on function ai_take(text, uuid) from public;
revoke execute on function ai_take(text, uuid) from anon;
grant execute on function ai_take(text, uuid) to authenticated;

-- 0007 Notes page: pin a note so it shows on the trip's 今日 screen (22 Nov 2026).
alter table notes add column if not exists pinned boolean not null default false;

-- 0008 Leave (soft), delete trip files, hand-over (5 Dec 2026).

alter table trip_members add column if not exists left_at timestamptz;

-- Access checks only count active members.
create or replace function is_trip_member(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from trip_members where trip_id = t and user_id = auth.uid() and left_at is null);
$$;
create or replace function trip_role(t uuid) returns member_role language sql stable security definer set search_path = public as $$
  select role from trip_members where trip_id = t and user_id = auth.uid() and left_at is null;
$$;

-- Active members can still read the names of people who left; people who left can't read anyone through that trip.
drop policy if exists "profiles: read members of shared trips" on profiles;
create policy "profiles: read members of shared trips" on profiles for select using (
  id = auth.uid() or exists (select 1 from trip_members a join trip_members b on a.trip_id = b.trip_id
    where a.user_id = auth.uid() and a.left_at is null and b.user_id = profiles.id)
);

-- Members no longer hard-delete themselves (that would erase their name from shared expenses); they leave via leave_trip().
drop policy if exists "members: managers remove or self leave" on trip_members;
create policy "members: managers remove" on trip_members for delete using (can_manage(trip_id) and role <> 'owner');

-- My balance in a trip, in base minor units: paid - my shares + settlements I sent - settlements I received (same as lib/money balances()).
create or replace function my_trip_balance(t uuid) returns bigint language sql stable security definer set search_path = public as $$
  select coalesce((select sum(base_minor) from expenses where trip_id = t and payer_id = auth.uid()), 0)
       - coalesce((select sum(share_minor) from expense_shares where trip_id = t and user_id = auth.uid()), 0)
       + coalesce((select sum(amount_minor) from settlements where trip_id = t and from_user = auth.uid()), 0)
       - coalesce((select sum(amount_minor) from settlements where trip_id = t and to_user = auth.uid()), 0);
$$;

-- Leave a trip: not the owner (hand over first), and only when settled up.
create or replace function leave_trip(p_trip uuid) returns void language plpgsql security definer set search_path = public as $$
declare r member_role;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  r := trip_role(p_trip);
  if r is null then raise exception 'not a member'; end if;
  if r = 'owner' then raise exception 'owner must hand over first'; end if;
  if abs(my_trip_balance(p_trip)) > 1 then raise exception 'settle up first'; end if;
  insert into activity_log (trip_id, user_id, text) values (p_trip, auth.uid(), 'Left the trip.');
  update trip_members set left_at = now() where trip_id = p_trip and user_id = auth.uid();
end $$;

-- Hand the trip to another active member; the old owner becomes a traveller (and may then leave).
create or replace function transfer_ownership(p_trip uuid, p_new uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if trip_role(p_trip) is distinct from 'owner' then raise exception 'only the owner can hand over'; end if;
  if p_new = auth.uid() then raise exception 'already the owner'; end if;
  if not exists (select 1 from trip_members where trip_id = p_trip and user_id = p_new and left_at is null) then raise exception 'that person is not an active member'; end if;
  update trip_members set role = 'owner' where trip_id = p_trip and user_id = p_new;
  update trip_members set role = 'traveller' where trip_id = p_trip and user_id = auth.uid();
  update trips set created_by = p_new where id = p_trip;
  insert into activity_log (trip_id, user_id, text) values (p_trip, auth.uid(), 'Handed the trip over to a new owner.');
end $$;

-- Rejoining by code brings a member back (with their history); preview counts active members only.
create or replace function join_trip(p_code text) returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into tid from trips where invite_code = upper(replace(p_code, '-', ''));
  if tid is null then raise exception 'unknown code'; end if;
  insert into trip_members (trip_id, user_id, role) values (tid, auth.uid(), 'traveller')
    on conflict (trip_id, user_id) do update set left_at = null where trip_members.left_at is not null;
  insert into activity_log (trip_id, user_id, text) values (tid, auth.uid(), 'Joined the trip.');
  return tid;
end $$;
create or replace function preview_trip(p_code text) returns table (id uuid, name text, destination text, emoji text, start_date date, end_date date, members int, plans int)
language sql security definer set search_path = public as $$
  select t.id, t.name, t.destination, t.emoji, t.start_date, t.end_date,
    (select count(*)::int from trip_members m where m.trip_id = t.id and m.left_at is null),
    (select count(*)::int from itinerary_items i where i.trip_id = t.id)
  from trips t where t.invite_code = upper(replace(p_code, '-', ''));
$$;

-- The owner may delete the trip's files (photos, receipts, documents) so deleting a trip leaves nothing behind.
drop policy if exists "storage: owner deletes trip files" on storage.objects;
create policy "storage: owner deletes trip files" on storage.objects for delete using (
  bucket_id in ('receipts', 'documents', 'photos') and trip_role((storage.foldername(name))[1]::uuid) = 'owner'
);

revoke execute on function my_trip_balance(uuid), leave_trip(uuid), transfer_ownership(uuid, uuid) from public, anon;
grant execute on function my_trip_balance(uuid), leave_trip(uuid), transfer_ownership(uuid, uuid) to authenticated;


-- 0009 回憶 trip films: what the family changed on each auto-made film (5 Dec 2026).
-- One row per trip and theme, only once someone edits; no row = the automatic version.
create table if not exists trip_films (
  trip_id uuid not null references trips(id) on delete cascade,
  theme text not null check (theme in ('full','sights','meals','moments')),
  title text check (char_length(title) <= 60),
  music text not null default 'auto' check (music in ('auto','none','warm','cine','road','cafe','pop')),
  hidden text[] not null default '{}',
  picked text[] not null default '{}',
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (trip_id, theme)
);
alter table trip_films enable row level security;
drop policy if exists "trip_films: members read" on trip_films;
drop policy if exists "trip_films: editors insert" on trip_films;
drop policy if exists "trip_films: editors update" on trip_films;
drop policy if exists "trip_films: editors delete" on trip_films;
create policy "trip_films: members read" on trip_films for select using (is_trip_member(trip_id));
create policy "trip_films: editors insert" on trip_films for insert with check (can_edit(trip_id));
create policy "trip_films: editors update" on trip_films for update using (can_edit(trip_id));
create policy "trip_films: editors delete" on trip_films for delete using (can_edit(trip_id));
revoke all on trip_films from anon;
grant select, insert, update, delete on trip_films to authenticated;
