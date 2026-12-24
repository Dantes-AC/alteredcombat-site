/**
 * Waiver tables, in a schema of their own so nothing here touches the staff login's tables.
 * Every statement can run again safely. A signed copy can't be edited: the database itself refuses.
 */
export const SCHEMA_SQL = `
create schema if not exists waivers;

create table if not exists waivers.events (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  drive_folder_id text,
  created_at timestamptz not null default now()
);

-- The exact words each version showed, the boxes included. Copies point here, so the wording can't drift from what was signed.
create table if not exists waivers.wordings (
  sha256 text primary key,
  version text not null,
  body jsonb not null,
  agree_text text not null,
  guardian_text text not null,
  first_used_at timestamptz not null default now()
);

create table if not exists waivers.signed (
  id uuid primary key,
  event_id uuid references waivers.events(id),
  wording_sha256 text not null references waivers.wordings(sha256),
  first text not null,
  last text not null,
  mobile text not null,
  email text not null,
  plays boolean not null,
  offers boolean,
  agreed boolean not null check (agreed),
  guardian boolean not null,
  replaces uuid unique references waivers.signed(id),
  ip text not null default '',
  device text not null default '',
  signed_at timestamptz not null default now()
);
create index if not exists signed_mobile on waivers.signed(mobile);
create index if not exists signed_event on waivers.signed(event_id);

create table if not exists waivers.kids (
  waiver_id uuid not null references waivers.signed(id) on delete cascade,
  position int not null,
  first text not null,
  last text not null,
  dob date not null,
  primary key (waiver_id, position)
);

-- One line each time a waiver is signed or checked at an event, so an event's list includes people who came with one already on record.
create table if not exists waivers.visits (
  id bigint generated always as identity primary key,
  event_id uuid not null references waivers.events(id),
  waiver_id uuid not null references waivers.signed(id) on delete cascade,
  kind text not null check (kind in ('signed','checked')),
  at timestamptz not null default now()
);
create index if not exists visits_event on waivers.visits(event_id, waiver_id);

-- How the player's emailed copy and the backup went.
create table if not exists waivers.copies (
  waiver_id uuid not null references waivers.signed(id) on delete cascade,
  kind text not null check (kind in ('email','backup')),
  status text not null check (status in ('done','failed','held','off')),
  detail text not null default '',
  at timestamptz not null default now(),
  primary key (waiver_id, kind)
);

-- One file for each waiver in each event's folder, so someone who comes back is in both.
create table if not exists waivers.drive_files (
  waiver_id uuid not null references waivers.signed(id) on delete cascade,
  event_id uuid not null references waivers.events(id) on delete cascade,
  file_id text not null,
  primary key (waiver_id, event_id)
);

create table if not exists waivers.settings (key text primary key, value text not null);

create or replace function waivers.keep_as_signed() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and current_setting('waivers.allow_delete', true) = 'on' then return old; end if;
  raise exception 'A signed waiver never changes. Sign a new copy instead.';
end $$;
create or replace trigger signed_never_changes before update or delete on waivers.signed for each row execute function waivers.keep_as_signed();
create or replace trigger kids_never_change before update or delete on waivers.kids for each row execute function waivers.keep_as_signed();
create or replace trigger wordings_never_change before update or delete on waivers.wordings for each row execute function waivers.keep_as_signed();
`;
