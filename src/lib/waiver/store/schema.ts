/**
 * Waiver tables and line tables, in schemas of their own so nothing here touches the staff login's tables.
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
-- Every line the signer saw and what they filled in, in order. The signed copy is written from this, so it never changes when the screens do.
alter table waivers.signed add column if not exists screens jsonb;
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

-- What people go by, for the queue and the board. It isn't part of what was signed, so it has its own table and can change.
-- person is their place on the waiver: 0 is the signer, 1 is the first kid.
create table if not exists waivers.handles (
  waiver_id uuid not null references waivers.signed(id) on delete cascade,
  person int not null,
  handle text not null,
  primary key (waiver_id, person)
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

create schema if not exists queue;
create sequence if not exists queue.places;

create table if not exists queue.games (
  id bigint generated always as identity primary key,
  event_id uuid not null references waivers.events(id) on delete cascade,
  day date not null,
  called_at timestamptz not null default now()
);
-- Whether the next game was ready when this one went in. If so, the time until the next one is how long this one took.
alter table queue.games add column if not exists next_ready boolean not null default false;

-- What people can play at an event, and how many are in a game. An event with nothing here has laser tag, 20 at a time.
create table if not exists queue.activations (
  event_id uuid not null references waivers.events(id) on delete cascade,
  kind text not null check (kind in ('laser','vr','nerf')),
  players int not null check (players between 1 and 20),
  primary key (event_id, kind)
);
alter table queue.games add column if not exists kind text not null default 'laser' check (kind in ('laser','vr','nerf'));

-- Whether games there split into a red team and a blue team. Empty means the usual for that activation, which is in the code.
alter table queue.activations add column if not exists teams boolean;

-- Friends who want the same game. The code is what's in their link and QR code.
create table if not exists queue.groups (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references waivers.events(id) on delete cascade,
  day date not null,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table queue.groups add column if not exists kind text not null default 'laser' check (kind in ('laser','vr','nerf'));

-- Whether they want to be on the same team or against each other. Whoever starts the group answers for everyone.
alter table queue.groups add column if not exists sides text check (sides in ('same','against'));

-- One phone's players: an adult, or a family. A group is several of these with the same place in line.
create table if not exists queue.parties (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references waivers.events(id) on delete cascade,
  day date not null,
  group_id uuid references queue.groups(id) on delete cascade,
  signers text[] not null default '{}',
  name text not null,
  players int not null check (players between 1 and 20),
  mobile text not null default '',
  texts boolean not null default false,
  texts_how text,
  texts_version text,
  status text not null check (status in ('gathering','waiting','called','done','left')),
  place bigint,
  game_id bigint references queue.games(id) on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  check (status <> 'waiting' or place is not null)
);
-- How many minutes before their game they asked to hear from us. Empty means when they're on deck.
alter table queue.parties add column if not exists heads_up int check (heads_up in (30, 45, 60));
alter table queue.parties add column if not exists color int;
-- The same answer, for a family that joined on one phone.
alter table queue.parties add column if not exists sides text check (sides in ('same','against'));
-- Which activation's queue it's in.
alter table queue.parties add column if not exists kind text not null default 'laser' check (kind in ('laser','vr','nerf'));
create index if not exists parties_line on queue.parties(event_id, day, status);

-- One row for each player, kids included, pointing at the person on the waiver: 0 is the signer, 1 is the first kid.
-- This is the record of who played, so anything kept about a person later can hang off it.
-- The slot is saved once they're in On Deck 1, so it doesn't change if someone else drops out.
create table if not exists queue.players (
  id uuid primary key default gen_random_uuid(),
  party_id uuid not null references queue.parties(id) on delete cascade,
  position int not null,
  waiver_id uuid references waivers.signed(id) on delete cascade,
  person int,
  name text not null,
  slot int check (slot between 1 and 20),
  unique (party_id, position),
  unique (party_id, waiver_id, person)
);
-- "Sam P." for someone who goes by something else in the queue, so their own phone can show who it is.
alter table queue.players add column if not exists legal text;
-- With teams on, the slot says which team they're on. pinned is someone crew put there. moved is someone whose team changed after their phone said which one.
alter table queue.players add column if not exists pinned boolean not null default false;
alter table queue.players add column if not exists moved boolean not null default false;
create index if not exists players_waiver on queue.players(waiver_id);

-- The two texts a party can get, once each: 2 is the heads-up, at the time they picked or when they reach On Deck 2 if that's sooner. 1 is On Deck 1.
-- texted is false for someone who said no, or who saw it on their screen as they joined. The preview only writes it down.
create table if not exists queue.notices (
  party_id uuid not null references queue.parties(id) on delete cascade,
  deck int not null check (deck in (1, 2)),
  texted boolean not null,
  at timestamptz not null default now(),
  primary key (party_id, deck)
);
`;
