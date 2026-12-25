import { db } from "@/lib/portal/db";
import type { Tx } from "@/lib/portal/shifts";

/** The two titles every crew list starts with. They can't be renamed, removed, or changed between senior and not. */
export const BUILT_IN_TITLES = ["senior event host", "event host"];
export const isBuiltIn = (name: string) => BUILT_IN_TITLES.includes(name.toLowerCase());

export type CrewTitle = { id: string; name: string; senior: boolean; sort: number };

export async function crewTitles(): Promise<CrewTitle[]> {
  const s = await db();
  return s<CrewTitle[]>`select id, name, senior, sort from portal_crew_titles order by sort, lower(name)`;
}

/** The title a new person gets when none was picked: Event Host. */
export async function defaultTitleId(tx?: Tx): Promise<string | null> {
  const q = (tx ?? (await db())) as Tx;
  const [t] = await q<{ id: string }[]>`select id from portal_crew_titles where lower(name) = 'event host'`;
  return t?.id ?? null;
}

/** A title id from a form, checked against the list. Anything else gets the default. */
export async function pickedTitleId(raw: string, tx?: Tx): Promise<string | null> {
  const q = (tx ?? (await db())) as Tx;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(raw)) {
    const [t] = await q<{ id: string }[]>`select id from portal_crew_titles where id = ${raw}`;
    if (t) return t.id;
  }
  return defaultTitleId(tx);
}

/** Puts a title on the crew list if it isn't there yet. An existing title keeps its senior mark. */
export async function ensureCrewTitle(tx: Tx, name: string, senior = false) {
  if (!name.trim()) return;
  await tx`insert into portal_crew_titles (name, senior) values (${name.trim()}, ${senior}) on conflict do nothing`;
}

/** Whether a shift with this title is for senior crew only. A title not on the list isn't. */
export async function titleIsSenior(name: string, tx?: Tx): Promise<boolean> {
  const q = (tx ?? (await db())) as Tx;
  const [t] = await q<{ senior: boolean }[]>`select senior from portal_crew_titles where lower(name) = lower(${name})`;
  return t?.senior ?? false;
}

/** Upcoming senior-only shifts this person is on, for a warning before their title stops counting as senior. */
export async function heldSeniorShifts(userIds: string[], tx?: Tx, exceptTitle?: string) {
  const q = (tx ?? (await db())) as Tx;
  if (!userIds.length) return [];
  const skip = exceptTitle ?? "";
  return q<{ name: string; event: string; starts_at: Date }[]>`
    select u.name, e.title as event, sh.starts_at from portal_signups su
    join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id join portal_users u on u.id = su.user_id
    where su.user_id = any(${userIds}::uuid[]) and su.status = 'active' and sh.senior_only and sh.ends_at > now()
      and (${skip} = '' or lower(coalesce(sh.title, '')) <> lower(${skip}))
    order by sh.starts_at limit 6`;
}
