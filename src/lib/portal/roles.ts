import { jobParts } from "@/lib/portal/job";
import type { Tx } from "@/lib/portal/shifts";

export const ROLE_ORDER = ["Floater", "Gear and referee", "Gear and line", "Sign-in"];
const rank = (name: string) => ROLE_ORDER.indexOf(name) + 1 || 99;

export type RoleRow = { id: string; name: string; description: string; sort: number; pay_bump_cents?: number | null };
export type TitleRow = { id: string; name: string; sort: number; pay_cents?: number | null };
export const DEFAULT_TITLES = ["Senior Event Host", "Event Host"];
const titleRank = (name: string) => DEFAULT_TITLES.indexOf(name) + 1 || 99;
export type ShiftCore = { id: string; job: string; senior_only: boolean; title: string | null; role_id: string | null; note: string | null };

/** What the table shows for a shift: stored values when set, otherwise what its job text says. */
export function shiftView(sh: ShiftCore, roles: RoleRow[]) {
  const d = jobParts(sh.job, sh.senior_only);
  const r = sh.role_id ? roles.find((x) => x.id === sh.role_id) : undefined;
  return {
    title: sh.title ?? d.title,
    role: r ? r.name : d.role,
    roleId: r?.id ?? null,
    description: r ? r.description : d.description,
    note: sh.note ?? d.note,
    sort: r ? r.sort : rank(d.role),
  };
}

/** The role list for the box at the top: stored roles once there are any, otherwise read from the job text. */
export function roleList(shifts: ShiftCore[], roles: RoleRow[]) {
  const out: { id: string | null; name: string; description: string; sort: number; used: number; bump: number | null }[] =
    roles.map((r) => ({ id: r.id, name: r.name, description: r.description, sort: r.sort, used: shifts.filter((s) => s.role_id === r.id).length, bump: r.pay_bump_cents ?? null }));
  for (const sh of shifts) {
    const v = shiftView(sh, roles);
    if (v.roleId) continue;
    const have = out.find((x) => x.name.toLowerCase() === v.role.toLowerCase());
    if (have) have.used++;
    else out.push({ id: null, name: v.role, description: v.description, sort: v.sort, used: 1, bump: null });
  }
  return out.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
}

/** Titles to pick from: stored titles once there are any, plus any title a shift shows. */
export function titleList(shifts: ShiftCore[], roles: RoleRow[], titles: TitleRow[]) {
  const out: { id: string | null; name: string; sort: number; used: number; pay: number | null }[] = titles.map((t) => ({ id: t.id, name: t.name, sort: t.sort, used: 0, pay: t.pay_cents ?? null }));
  if (!titles.length) for (const n of DEFAULT_TITLES) out.push({ id: null, name: n, sort: titleRank(n), used: 0, pay: null });
  for (const sh of shifts) {
    const name = shiftView(sh, roles).title;
    const have = out.find((x) => x.name === name);
    if (have) have.used++;
    else out.push({ id: null, name, sort: 99, used: 1, pay: null });
  }
  return out.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
}

/**
 * Stores the roles, titles, and notes the table already shows, so they can be edited.
 * Only fills empty values, so nothing on screen changes. Runs when the owner saves an edit.
 */
export async function ensureRoles(tx: Tx, eventId: string) {
  const roles = await tx<RoleRow[]>`select id, name, description, sort from portal_event_roles where event_id = ${eventId} order by sort, name`;
  const shifts = await tx<ShiftCore[]>`select id, job, senior_only, title, role_id, note from portal_shifts where event_id = ${eventId} and role_id is null order by starts_at, job for update`;
  for (const sh of shifts) {
    const v = shiftView(sh, roles);
    let r = roles.find((x) => x.name.toLowerCase() === v.role.toLowerCase());
    if (!r) {
      const sort = roles.some((x) => x.sort === v.sort) || v.sort === 99 ? Math.max(0, ...roles.map((x) => x.sort)) + 1 : v.sort;
      [r] = await tx<RoleRow[]>`insert into portal_event_roles (event_id, name, description, sort) values (${eventId}, ${v.role}, ${v.description}, ${sort})
        returning id, name, description, sort`;
      roles.push(r);
    }
    await tx`update portal_shifts set role_id = ${r.id}, title = coalesce(title, ${v.title}), note = coalesce(note, ${v.note || null}) where id = ${sh.id}`;
  }
  // Titles: keep a stored list with every title a shift uses (Senior Event Host and Event Host first).
  const titles = await tx<TitleRow[]>`select id, name, sort from portal_event_titles where event_id = ${eventId}`;
  const used = await tx<{ title: string }[]>`select distinct title from portal_shifts where event_id = ${eventId} and title is not null`;
  const want = [...new Set([...(titles.length ? [] : DEFAULT_TITLES), ...used.map((u) => u.title)])];
  let next = Math.max(DEFAULT_TITLES.length, ...titles.map((t) => t.sort)) + 1;
  for (const name of want) {
    if (titles.some((t) => t.name === name)) continue;
    const sort = titleRank(name) < 99 ? titleRank(name) : next++;
    await tx`insert into portal_event_titles (event_id, name, sort) values (${eventId}, ${name}, ${sort})`;
    await tx`insert into portal_crew_titles (name, senior) values (${name}, false) on conflict do nothing`;
    titles.push({ id: "", name, sort });
  }
}
