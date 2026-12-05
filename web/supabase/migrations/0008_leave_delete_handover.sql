-- Leave (soft), delete trip files, and hand-over (5 Dec 2026).
-- A member who leaves keeps their row (left_at set) so their name, expenses and payments stay in the trip's history.
-- Left members lose access, are not counted, and can't be added to new expenses. Rejoining by invite code clears left_at.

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
