import { db } from "@/lib/portal/db";
import type { Tx } from "@/lib/portal/shifts";

/** The two titles every crew list starts with. They can't be renamed or removed. */
export const BUILT_IN_TITLES = ["senior event host", "event host"];
export const isBuiltIn = (name: string) => BUILT_IN_TITLES.includes(name.toLowerCase());

export type CrewTitle = { id: string; name: string; sort: number };

export async function crewTitles(): Promise<CrewTitle[]> {
  const s = await db();
  return s<CrewTitle[]>`select id, name, sort from portal_crew_titles order by sort, lower(name)`;
}

/** Every checked box in the title table: people with title holder can take shifts with title takes. */
export async function titleRights(tx?: Tx): Promise<{ holder: string; takes: string }[]> {
  const q = (tx ?? (await db())) as Tx;
  return q<{ holder: string; takes: string }[]>`select holder, takes from portal_title_rights`;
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

/** Puts a title on the crew list if it isn't there yet. A new title can take only its own shifts. */
export async function ensureCrewTitle(tx: Tx, name: string) {
  if (!name.trim()) return;
  await tx`insert into portal_crew_titles (name) values (${name.trim()}) on conflict do nothing`;
}

/**
 * Upcoming shifts these people are on that a title (by id) can't take, for a warning before saving.
 */
export async function shiftsTitleCantTake(userIds: string[], titleId: string | null, tx?: Tx) {
  const q = (tx ?? (await db())) as Tx;
  if (!userIds.length) return [];
  return q<{ name: string; event: string; starts_at: Date; title: string }[]>`
    select u.name, e.title as event, sh.starts_at, portal_shift_title(sh.id) as title from portal_signups su
    join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id join portal_users u on u.id = su.user_id
    where su.user_id = any(${userIds}::uuid[]) and su.status = 'active' and sh.ends_at > now()
      and not exists (select 1 from portal_title_rights r join portal_crew_titles ct on ct.id = r.takes
                      where r.holder = ${titleId}::uuid and lower(ct.name) = lower(portal_shift_title(sh.id)))
    order by sh.starts_at limit 6`;
}
