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
