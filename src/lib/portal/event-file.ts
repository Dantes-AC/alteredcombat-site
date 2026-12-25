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
  return { kind: "altered-combat-event", version: VERSION, event: e, titles, roles, shifts, questions, notices };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null);

/** Makes a new draft event from a file. Checks every value. Returns the new event's id, or an error to show. */
export async function importEvent(raw: string): Promise<{ id: string } | { error: string }> {
  let f: File;
  try { f = JSON.parse(raw); } catch { return { error: "That file isn't an event file." }; }
  if (!f || f.kind !== "altered-combat-event" || f.version !== VERSION || typeof f.event !== "object") return { error: "That file isn't an event file from the staff portal." };
  const e = f.event;
  const title = text(e.title, 120).trim();
  if (!title || !DAY.test(e.starts_on) || !DAY.test(e.ends_on) || e.ends_on < e.starts_on) return { error: "The event in that file is missing its title or dates." };
  const arr = <T,>(v: unknown, max: number): T[] => (Array.isArray(v) ? (v.slice(0, max) as T[]) : []);
  const shifts = arr<File["shifts"][number]>(f.shifts, 500);
  for (const sh of shifts) {
    const a = Date.parse(sh?.starts_at), b = Date.parse(sh?.ends_at);
    if (!a || !b || b <= a || !int(sh.slots, 1, 100)) return { error: "A shift in that file has bad times or spots." };
  }
  const s = await db();
  return s.begin(async (tx) => {
    const [ev] = await tx<{ id: string }[]>`
      insert into portal_events (title, location, starts_on, ends_on, details, signup_mode, max_crew, min_hours, drop_cutoff_hours, signups_close_on)
      values (${title}, ${text(e.location, 200)}, ${e.starts_on}, ${e.ends_on}, ${text(e.details, 4000)},
        ${["shift", "event", "both"].includes(e.signup_mode) ? e.signup_mode : "shift"}, ${int(e.max_crew, 1, 1000)},
        ${typeof e.min_hours === "number" && e.min_hours >= 0 && e.min_hours < 1000 ? e.min_hours : 0}, ${int(e.drop_cutoff_hours, 0, 1000) ?? 72},
        ${e.signups_close_on && DAY.test(e.signups_close_on) ? e.signups_close_on : null})
      returning id`;
    for (const t of arr<File["titles"][number]>(f.titles, 50)) {
      const name = text(t?.name, 60).trim();
      if (name) await tx`insert into portal_event_titles (event_id, name, sort, pay_cents) values (${ev.id}, ${name}, ${int(t.sort, 0, 1000) ?? 0}, ${int(t.pay_cents, 0, 1_000_000)})`;
    }
    const roleIds = new Map<string, string>();
    for (const r of arr<File["roles"][number]>(f.roles, 50)) {
      const name = text(r?.name, 60).trim();
      if (!name || roleIds.has(name)) continue;
      const [row] = await tx<{ id: string }[]>`insert into portal_event_roles (event_id, name, description, sort, pay_bump_cents)
        values (${ev.id}, ${name}, ${text(r.description, 300)}, ${int(r.sort, 0, 1000) ?? 0}, ${int(r.pay_bump_cents, 0, 1_000_000)}) returning id`;
      roleIds.set(name, row.id);
    }
    for (const sh of shifts) {
      await tx`insert into portal_shifts (event_id, starts_at, ends_at, job, slots, senior_only, title, role_id, note)
        values (${ev.id}, ${new Date(sh.starts_at)}, ${new Date(sh.ends_at)}, ${text(sh.job, 200) || "Crew"}, ${sh.slots}, ${sh.senior_only === true},
          ${text(sh.title, 60) || null}, ${(sh.role && roleIds.get(text(sh.role, 60))) || null}, ${text(sh.note, 200) || null})`;
    }
    for (const q of arr<File["questions"][number]>(f.questions, 30)) {
      const label = text(q?.label, 120).trim();
      if (!label) continue;
      const kind = q.kind === "text" ? "text" : "choice";
      const choices = kind === "choice" ? arr<string>(q.choices, 30).map((c) => text(c, 40).trim()).filter(Boolean) : [];
      if (kind === "choice" && choices.length < 2) continue;
      await tx`insert into portal_questions (label, kind, choices, required, sort, event_id) values (${label}, ${kind}, ${choices}, ${q.required === true}, ${int(q.sort, 0, 1000) ?? 0}, ${ev.id})`;
    }
    for (const n of arr<File["notices"][number]>(f.notices, 50)) {
      const t = text(n?.title, 120).trim(), b = text(n?.body, 4000).trim();
      if (t && b) await tx`insert into portal_notices (title, body, pinned, event_id) values (${t}, ${b}, ${n.pinned === true}, ${ev.id})`;
    }
    return { id: ev.id };
  });
}
