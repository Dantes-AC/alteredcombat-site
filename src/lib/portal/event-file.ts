import "server-only";
import { db } from "./db";

// An event as a file: its details, titles and pay, roles, shifts, questions, and notices.
// Never people, sign-ups, or answers. Used to copy an event from the preview to the live site.
const VERSION = 1;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type File = {
  kind: "altered-combat-event"; version: number;
  event: { title: string; location: string; starts_on: string; ends_on: string; details: string; signup_mode: string; max_crew: number | null; min_hours: number; drop_cutoff_hours: number; signups_close_on: string | null };
  titles: { name: string; sort: number; pay_cents: number | null }[];
  roles: { name: string; description: string; sort: number; pay_bump_cents: number | null }[];
  shifts: { starts_at: string; ends_at: string; job: string; slots: number; senior_only: boolean; title: string | null; role: string | null; note: string | null }[];
  questions: { label: string; kind: string; choices: string[]; required: boolean; sort: number }[];
  notices: { title: string; body: string; pinned: boolean }[];
  /** Crew titles this event uses. Older files don't have it. */
  crew_titles?: { name: string; senior?: boolean }[];
  /** The title table among those titles: people with title holder can take shifts with title takes. */
  title_rights?: { holder: string; takes: string }[];
};

export async function exportEvent(eventId: string): Promise<File | null> {
  const s = await db();
  const [e] = await s<File["event"][]>`select title, location, starts_on::text, ends_on::text, details, signup_mode, max_crew, min_hours::float8 as min_hours, drop_cutoff_hours, signups_close_on::text
    from portal_events where id = ${eventId}`;
  if (!e) return null;
  const titles = await s<File["titles"]>`select name, sort, pay_cents from portal_event_titles where event_id = ${eventId} order by sort, created_at`;
  const roles = await s<File["roles"]>`select name, description, sort, pay_bump_cents from portal_event_roles where event_id = ${eventId} order by sort, created_at`;
  const shifts = await s<File["shifts"]>`select to_char(sh.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as starts_at, to_char(sh.ends_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as ends_at,
      sh.job, sh.slots, sh.senior_only, sh.title, r.name as role, sh.note
    from portal_shifts sh left join portal_event_roles r on r.id = sh.role_id where sh.event_id = ${eventId} order by sh.starts_at, sh.created_at`;
  const questions = await s<File["questions"]>`select label, kind, choices, required, sort from portal_questions where event_id = ${eventId} and archived_at is null order by sort, created_at`;
  const notices = await s<File["notices"]>`select title, body, pinned from portal_notices where event_id = ${eventId} and not archived order by created_at`;
  const crew_titles = await s<{ name: string }[]>`select t.name from portal_crew_titles t
    where exists (select 1 from portal_event_titles et where et.event_id = ${eventId} and lower(et.name) = lower(t.name))
       or exists (select 1 from portal_shifts sh where sh.event_id = ${eventId} and lower(portal_shift_title(sh.id)) = lower(t.name)) order by t.sort, t.name`;
  const names = crew_titles.map((t) => t.name.toLowerCase());
  const title_rights = names.length ? await s<{ holder: string; takes: string }[]>`select h.name as holder, t.name as takes from portal_title_rights r
    join portal_crew_titles h on h.id = r.holder join portal_crew_titles t on t.id = r.takes
    where lower(h.name) = any(${names}) and lower(t.name) = any(${names}) order by h.sort, h.name, t.sort, t.name` : [];
  return { kind: "altered-combat-event", version: VERSION, event: e, titles, roles, shifts, questions, notices, crew_titles, title_rights };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const line = (v: unknown, max: number) => text(v, max).replace(/[\r\n\t]+/g, " ").trim();
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const realDay = (v: unknown): v is string => typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
const int = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null);

/** Makes a new draft event from a file. Checks every value. Returns the new event's id, or an error to show. */
export async function importEvent(raw: string): Promise<{ id: string } | { error: string }> {
  let f: File;
  try { f = JSON.parse(raw); } catch { return { error: "That file isn't an event file." }; }
  if (!isObj(f) || f.kind !== "altered-combat-event" || f.version !== VERSION || !isObj(f.event)) return { error: "That file isn't an event file from the staff portal." };
  const e = f.event;
  const title = line(e.title, 120);
  if (!title || !realDay(e.starts_on) || !realDay(e.ends_on) || e.ends_on < e.starts_on) return { error: "The event in that file is missing its title or dates." };
  const arr = <T,>(v: unknown, max: number): T[] => (Array.isArray(v) ? (v.slice(0, max) as T[]) : []);
  const shifts = arr<File["shifts"][number]>(f.shifts, 500).filter(isObj);
  // Shifts stay under a day long and within a year of the event (the app lets setup shifts fall outside its days).
  const first = Date.parse(e.starts_on + "T00:00:00-07:00") - 366 * 864e5, last = Date.parse(e.ends_on + "T00:00:00-07:00") + 367 * 864e5;
  for (const sh of shifts) {
    const a = typeof sh.starts_at === "string" ? Date.parse(sh.starts_at) : NaN, b = typeof sh.ends_at === "string" ? Date.parse(sh.ends_at) : NaN;
    if (!a || !b || b <= a || b - a > 864e5 || a < first || b > last || !int(sh.slots, 1, 100)) return { error: "A shift in that file has bad times or spots." };
  }
  const s = await db();
  return s.begin(async (tx) => {
    const [ev] = await tx<{ id: string }[]>`
      insert into portal_events (title, location, starts_on, ends_on, details, signup_mode, max_crew, min_hours, drop_cutoff_hours, signups_close_on)
      values (${title}, ${line(e.location, 200)}, ${e.starts_on}, ${e.ends_on}, ${text(e.details, 4000)},
        ${["shift", "event", "both"].includes(e.signup_mode) ? e.signup_mode : "shift"}, ${int(e.max_crew, 1, 1000)},
        ${typeof e.min_hours === "number" && e.min_hours >= 0 && e.min_hours < 1000 ? e.min_hours : 0}, ${int(e.drop_cutoff_hours, 0, 1000) ?? 72},
        ${realDay(e.signups_close_on) ? e.signups_close_on : null})
      returning id`;
    // Titles already on this site keep their boxes in the title table. Only titles new to this site take the file's boxes.
    const before = new Set((await tx<{ n: string }[]>`select lower(name) as n from portal_crew_titles`).map((r) => r.n));
    for (const t of arr<{ name: string }>(f.crew_titles, 50)) {
      const name = isObj(t) ? line(t.name, 60) : "";
      if (name) await tx`insert into portal_crew_titles (name) values (${name}) on conflict do nothing`;
    }
    for (const t of arr<File["titles"][number]>(f.titles, 50)) {
      const name = isObj(t) ? line(t.name, 60) : "";
      if (name) {
        await tx`insert into portal_event_titles (event_id, name, sort, pay_cents) values (${ev.id}, ${name}, ${int(t.sort, 0, 1000) ?? 0}, ${int(t.pay_cents, 0, 1_000_000)})`;
        await tx`insert into portal_crew_titles (name) values (${name}) on conflict do nothing`;
      }
    }
    const roleIds = new Map<string, string>();
    for (const r of arr<File["roles"][number]>(f.roles, 50)) {
      const name = isObj(r) ? line(r.name, 60) : "";
      if (!name || roleIds.has(name)) continue;
      const [row] = await tx<{ id: string }[]>`insert into portal_event_roles (event_id, name, description, sort, pay_bump_cents)
        values (${ev.id}, ${name}, ${line(r.description, 300)}, ${int(r.sort, 0, 1000) ?? 0}, ${int(r.pay_bump_cents, 0, 1_000_000)}) returning id`;
      roleIds.set(name, row.id);
    }
    for (const sh of shifts) {
      await tx`insert into portal_shifts (event_id, starts_at, ends_at, job, slots, senior_only, title, role_id, note)
        values (${ev.id}, ${new Date(sh.starts_at)}, ${new Date(sh.ends_at)}, ${line(sh.job, 200) || "Crew"}, ${sh.slots}, ${sh.senior_only === true},
          ${line(sh.title, 60) || null}, ${(sh.role && roleIds.get(line(sh.role, 60))) || null}, ${line(sh.note, 200) || null})`;
    }
    for (const r of arr<{ holder: string; takes: string }>(f.title_rights, 400)) {
      const h = isObj(r) ? line(r.holder, 60) : "", t = isObj(r) ? line(r.takes, 60) : "";
      if (!h || !t || (before.has(h.toLowerCase()) && before.has(t.toLowerCase()))) continue;
      await tx`insert into portal_title_rights (holder, takes)
        select a.id, b.id from portal_crew_titles a, portal_crew_titles b where lower(a.name) = lower(${h}) and lower(b.name) = lower(${t})
        on conflict do nothing`;
    }
    for (const q of arr<File["questions"][number]>(f.questions, 30)) {
      const label = isObj(q) ? line(q.label, 120) : "";
      if (!label) continue;
      const kind = q.kind === "text" ? "text" : "choice";
      const choices = kind === "choice" ? arr<string>(q.choices, 30).map((c) => line(c, 40)).filter(Boolean) : [];
      if (kind === "choice" && choices.length < 2) continue;
      await tx`insert into portal_questions (label, kind, choices, required, sort, event_id) values (${label}, ${kind}, ${choices}, ${q.required === true}, ${int(q.sort, 0, 1000) ?? 0}, ${ev.id})`;
    }
    for (const n of arr<File["notices"][number]>(f.notices, 50)) {
      if (!isObj(n)) continue;
      const t = line(n.title, 120), b = text(n.body, 4000).trim();
      if (t && b) await tx`insert into portal_notices (title, body, pinned, event_id) values (${t}, ${b}, ${n.pinned === true}, ${ev.id})`;
    }
    return { id: ev.id };
  });
}
