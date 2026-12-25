// Portal tables. Every statement is idempotent so it can run on each cold start.
export const SCHEMA_SQL = `
create extension if not exists citext;

create table if not exists portal_users (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  name text not null default '',
  phone text not null default '',
  password_hash text,
  role text not null default 'none' check (role in ('none','staff','owner')),
  status text not null default 'unverified' check (status in ('unverified','pending','active','inactive','declined')),
  senior boolean not null default false,
  totp_secret_enc text,
  totp_enabled boolean not null default false,
  recovery_codes text[] not null default '{}',
  failed_logins int not null default 0,
  locked_until timestamptz,
  email_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists portal_sessions (
  id_hash text primary key,
  user_id uuid not null references portal_users(id) on delete cascade,
  mfa_passed boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ip text not null default '',
  user_agent text not null default ''
);
create index if not exists portal_sessions_user on portal_sessions(user_id);

create table if not exists portal_tokens (
  token_hash text primary key,
  kind text not null check (kind in ('invite','verify','reset')),
  email citext not null,
  user_id uuid references portal_users(id) on delete cascade,
  role text,
  senior boolean not null default false,
  created_by uuid references portal_users(id) on delete set null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists portal_tokens_email on portal_tokens(email);

create table if not exists portal_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  location text not null default '',
  starts_on date not null,
  ends_on date not null,
  details text not null default '',
  signup_mode text not null default 'shift' check (signup_mode in ('shift','event','both')),
  max_crew int,
  min_hours numeric(5,2) not null default 0,
  drop_cutoff_hours int not null default 72,
  published_at timestamptz,
  announced_at timestamptz,
  created_at timestamptz not null default now()
);

alter table portal_events add column if not exists signups_close_on date;

create table if not exists portal_shifts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references portal_events(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  job text not null default 'Crew',
  slots int not null default 1 check (slots > 0),
  senior_only boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists portal_shifts_event on portal_shifts(event_id);

create table if not exists portal_signups (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references portal_shifts(id) on delete cascade,
  user_id uuid not null references portal_users(id) on delete cascade,
  status text not null default 'active' check (status in ('active','dropped')),
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  dropped_at timestamptz
);
create unique index if not exists portal_signups_one_active on portal_signups(shift_id, user_id) where status = 'active';

create table if not exists portal_event_crew (
  event_id uuid not null references portal_events(id) on delete cascade,
  user_id uuid not null references portal_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists portal_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('drop','swap')),
  signup_id uuid not null references portal_signups(id) on delete cascade,
  from_user uuid not null references portal_users(id) on delete cascade,
  to_user uuid references portal_users(id) on delete cascade,
  status text not null default 'open' check (status in ('open','accepted','approved','declined','cancelled')),
  note text not null default '',
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists portal_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  pinned boolean not null default false,
  emailed_at timestamptz,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists portal_notice_reads (
  notice_id uuid not null references portal_notices(id) on delete cascade,
  user_id uuid not null references portal_users(id) on delete cascade,
  primary key (notice_id, user_id)
);

create table if not exists portal_audit (
  id bigserial primary key,
  actor uuid references portal_users(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}',
  ip text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists portal_rate (
  key text primary key,
  window_start timestamptz not null,
  count int not null
);

create table if not exists portal_pow_used (
  sig text primary key,
  expires_at timestamptz not null
);

create table if not exists portal_settings (
  key text primary key,
  value text not null
);

create table if not exists portal_outbox (
  id bigserial primary key,
  to_email text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);
-- Dec 23 changes (plan section 15)
alter table portal_users add column if not exists sms_consent boolean not null default false;
alter table portal_users add column if not exists totp_last_step bigint;
alter table portal_users add column if not exists sms_consent_at timestamptz;
alter table portal_users add column if not exists signup_event_id uuid references portal_events(id) on delete set null;
alter table portal_events add column if not exists signup_code text unique;

create table if not exists portal_trusted_devices (
  token_hash text primary key,
  user_id uuid not null references portal_users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  user_agent text not null default ''
);
create index if not exists portal_trusted_devices_user on portal_trusted_devices(user_id);

-- Every yes or no to work texts, with the exact wording shown, where, and when.
create table if not exists portal_sms_consent_log (
  id bigserial primary key,
  user_id uuid not null references portal_users(id) on delete cascade,
  consented boolean not null,
  phone text not null default '',
  wording text not null,
  source text not null,
  ip text not null default '',
  user_agent text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists portal_sms_consent_log_user on portal_sms_consent_log(user_id);

-- Dec 24: roles you can name and describe per event, and stored title, role, and note per shift.
-- Shifts without a stored role still show the role read from their job text.
create table if not exists portal_event_roles (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references portal_events(id) on delete cascade,
  name text not null,
  description text not null default '',
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists portal_event_roles_event on portal_event_roles(event_id);
alter table portal_shifts add column if not exists title text;
alter table portal_shifts add column if not exists role_id uuid references portal_event_roles(id) on delete set null;
alter table portal_shifts add column if not exists note text;

-- What crew see for a shift: the stored role and its description once roles are set, otherwise the job text.
create or replace function portal_job_label(p_shift uuid) returns text language sql stable as $fn$
  select case when r.id is null then sh.job
    else r.name || coalesce(': ' || nullif(r.description, ''), '') || coalesce(', then ' || lower(nullif(sh.note, '')), '') end
  from portal_shifts sh left join portal_event_roles r on r.id = sh.role_id where sh.id = p_shift
$fn$;

-- Dec 24: the titles you can pick for an event's shifts (Senior Event Host, Event Host, and so on).
create table if not exists portal_event_titles (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references portal_events(id) on delete cascade,
  name text not null,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists portal_event_titles_event on portal_event_titles(event_id);

-- Dec 24: pay. An hourly rate per title, plus an optional extra per hour for heavier roles. Empty means not set.
alter table portal_event_titles add column if not exists pay_cents int check (pay_cents >= 0);
alter table portal_event_roles add column if not exists pay_bump_cents int check (pay_bump_cents >= 0);
create or replace function portal_shift_title(p_shift uuid) returns text language sql stable as $fn$
  select coalesce(sh.title, case when sh.senior_only then 'Senior Event Host' else 'Event Host' end) from portal_shifts sh where sh.id = p_shift
$fn$;
create or replace function portal_shift_base_cents(p_shift uuid) returns int language sql stable as $fn$
  select t.pay_cents from portal_shifts sh join portal_event_titles t on t.event_id = sh.event_id and t.name = portal_shift_title(sh.id) where sh.id = p_shift limit 1
$fn$;
create or replace function portal_shift_bump_cents(p_shift uuid) returns int language sql stable as $fn$
  select r.pay_bump_cents from portal_shifts sh join portal_event_roles r on r.id = sh.role_id where sh.id = p_shift
$fn$;
create or replace function portal_shift_role(p_shift uuid) returns text language sql stable as $fn$
  select r.name from portal_shifts sh join portal_event_roles r on r.id = sh.role_id where sh.id = p_shift
$fn$;

-- Dec 24: questions for crew (T-shirt size and so on). Answers are kept when a question is edited or removed.
create table if not exists portal_questions (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  kind text not null default 'choice' check (kind in ('choice','text')),
  choices text[] not null default '{}',
  required boolean not null default false,
  sort int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists portal_answers (
  user_id uuid not null references portal_users(id) on delete cascade,
  question_id uuid not null references portal_questions(id) on delete cascade,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
insert into portal_settings (key, value) values ('questions_seeded', '1') on conflict (key) do nothing;

-- Each event has its own crew, notices, and questions. The crew list behind it stays one list.
create table if not exists portal_event_invites (
  event_id uuid not null references portal_events(id) on delete cascade,
  user_id uuid not null references portal_users(id) on delete cascade,
  invited_at timestamptz not null default now(),
  invited_by uuid references portal_users(id) on delete set null,
  emailed_at timestamptz,
  primary key (event_id, user_id)
);
create index if not exists portal_event_invites_user on portal_event_invites (user_id);
alter table portal_notices add column if not exists event_id uuid references portal_events(id) on delete cascade;
alter table portal_questions add column if not exists event_id uuid references portal_events(id) on delete cascade;
alter table portal_tokens add column if not exists event_id uuid references portal_events(id) on delete set null;

-- One time: questions and notices from before this change join the next event (or the newest one),
-- and anyone already on an event's shifts counts as invited to it. Nobody is emailed. With no event
-- to join, the old rows are archived instead, so nothing waits to land on some later event.
create temp table if not exists portal_mig_target on commit drop as
  select id from portal_events
  order by (ends_on < (now() at time zone 'America/Phoenix')::date), case when ends_on >= (now() at time zone 'America/Phoenix')::date then starts_on end asc, starts_on desc
  limit 1;
update portal_questions q set archived_at = now()
  where q.event_id is null and q.archived_at is null and not exists (select 1 from portal_settings where key = 'per_event_v1')
    and (not exists (select 1 from portal_mig_target)
      or exists (select 1 from portal_questions x where x.event_id = (select id from portal_mig_target) and x.archived_at is null and lower(x.label) = lower(q.label)));
update portal_questions set event_id = (select id from portal_mig_target)
  where event_id is null and exists (select 1 from portal_mig_target) and not exists (select 1 from portal_settings where key = 'per_event_v1');
update portal_notices set archived = true
  where event_id is null and not exists (select 1 from portal_mig_target) and not exists (select 1 from portal_settings where key = 'per_event_v1');
update portal_notices set event_id = (select id from portal_mig_target)
  where event_id is null and exists (select 1 from portal_mig_target) and not exists (select 1 from portal_settings where key = 'per_event_v1');
insert into portal_event_invites (event_id, user_id, emailed_at)
  select distinct sh.event_id, su.user_id, now() from portal_signups su join portal_shifts sh on sh.id = su.shift_id
  where su.status = 'active' and not exists (select 1 from portal_settings where key = 'per_event_v1')
  union
  select event_id, user_id, now() from portal_event_crew where not exists (select 1 from portal_settings where key = 'per_event_v1')
  on conflict do nothing;
insert into portal_settings (key, value) values ('per_event_v1', '1') on conflict (key) do nothing;
drop table if exists portal_mig_target;
`;
