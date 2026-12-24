"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { audit } from "@/lib/portal/audit";
import { siteUrl } from "@/lib/portal/request";
import { RuleError, signUpForShift } from "@/lib/portal/shifts";
import { confirmShift } from "@/lib/portal/notify";
import { azToDate } from "@/lib/portal/time";
import { ensureRoles } from "@/lib/portal/roles";

const UUID = /^[0-9a-f-]{36}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{1,2}:\d{2}$/;
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const uid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : "");
const page = (eid: string, q: Record<string, string> = {}) => `/account/admin/events/${eid}${Object.keys(q).length ? "?" + new URLSearchParams(q) : ""}`;

// ---------- Person dropdown: saves on pick, with undo ----------
export type SpotPerson = { signupId: string; userId: string; name: string } | null;
export type SpotResult = { ok: boolean; message: string; current: SpotPerson; undo?: { drop: string | null; restore: string | null } };

async function spotNow(shiftId: string, signupId: string | null): Promise<SpotPerson> {
  if (!signupId) return null;
  const s = await db();
  const [r] = await s<{ id: string; user_id: string; name: string }[]>`
    select su.id, su.user_id, u.name from portal_signups su join portal_users u on u.id = su.user_id
    where su.id = ${signupId} and su.shift_id = ${shiftId} and su.status = 'active'`;
  return r ? { signupId: r.id, userId: r.user_id, name: r.name } : null;
}

/** Puts a person on a spot, swaps who is there, or leaves the spot open. */
export async function setSpot(a: { event: string; shift: string; from: string | null; to: string | null }): Promise<SpotResult> {
  const me = await requireUser("owner");
  const shiftId = uid(a.shift), from = a.from ? uid(a.from) : null, to = a.to ? uid(a.to) : null;
  if (!shiftId || (a.from && !from) || (a.to && !to)) return { ok: false, message: "That didn't save. Reload the page and try again.", current: null };
  const s = await db();
  const [sh] = await s<{ event_id: string }[]>`select event_id from portal_shifts where id = ${shiftId}`;
  if (!sh || sh.event_id !== a.event) return { ok: false, message: "That shift is gone. Reload the page.", current: null };
  const before = await spotNow(shiftId, from);
  if (from && !before) return { ok: false, message: "Someone changed this spot first. Reload the page to see who's on it.", current: null };
  if (before && to && before.userId === to) return { ok: true, message: "No change.", current: before };

  if (before) await s`update portal_signups set status = 'dropped', dropped_at = now() where id = ${before.signupId} and status = 'active'`;
  if (!to) {
    await audit(me.id, "signup.removed_by_owner", { signup: before?.signupId });
    return { ok: true, message: `${before?.name ?? "They"} came off the shift.`, current: null, undo: { drop: null, restore: before?.signupId ?? null } };
  }
  const [u] = await s<{ id: string; email: string; name: string; phone: string; role: "staff" | "owner"; status: "active"; senior: boolean; totp_enabled: boolean; sms_consent: boolean }[]>`
    select id, email, name, phone, role, status, senior, totp_enabled, sms_consent from portal_users where id = ${to} and status = 'active' and role in ('staff','owner')`;
  try {
    if (!u) throw new RuleError("That person isn't an active crew member.");
    const { signupId, shift } = await signUpForShift(u, shiftId, true);
    await audit(me.id, before ? "signup.replaced_by_owner" : "signup.added_by_owner", { shift: shiftId, user: u.id, replaced: before?.signupId });
    const [e] = await s<{ title: string; location: string }[]>`select title, location from portal_events where id = ${sh.event_id}`;
    await confirmShift({ to: u.email, name: u.name, signupId, eventTitle: e.title, job: shift.job, location: e.location,
      start: new Date(shift.starts_at), end: new Date(shift.ends_at), base: await siteUrl() }).catch(console.error);
    return { ok: true, message: before ? `${u.name} is on instead of ${before.name}.` : `${u.name} added.`, current: { signupId, userId: u.id, name: u.name }, undo: { drop: signupId, restore: before?.signupId ?? null } };
  } catch (err) {
    if (before) await s`update portal_signups set status = 'active', dropped_at = null where id = ${before.signupId}`;
    const msg = err instanceof RuleError ? err.message : "That didn't save.";
    if (!(err instanceof RuleError)) console.error(err);
    return { ok: false, message: msg, current: before };
  }
}

/** Takes back the last pick: puts back exactly the sign-up that was there before. */
export async function undoSpot(a: { event: string; shift: string; drop: string | null; restore: string | null }): Promise<SpotResult> {
  const me = await requireUser("owner");
  const shiftId = uid(a.shift), drop = a.drop ? uid(a.drop) : null, restore = a.restore ? uid(a.restore) : null;
  if (!shiftId) return { ok: false, message: "Undo didn't work. Reload the page.", current: null };
  const s = await db();
  try {
    await s.begin(async (tx) => {
      await tx`select id from portal_shifts where id = ${shiftId} and event_id = ${a.event} for update`;
      if (drop) await tx`update portal_signups set status = 'dropped', dropped_at = now() where id = ${drop} and shift_id = ${shiftId} and status = 'active'`;
      if (restore) {
        const [r] = await tx<{ ok: boolean }[]>`
          select (select count(*) from portal_signups where shift_id = ${shiftId} and status = 'active')
                 < (select slots from portal_shifts where id = ${shiftId}) as ok`;
        if (!r?.ok) throw new RuleError("Undo didn't work because the shift is full now.");
        const done = await tx`update portal_signups set status = 'active', dropped_at = null where id = ${restore} and shift_id = ${shiftId} and status = 'dropped'`;
        if (!done.count) throw new RuleError("Undo didn't work. Reload the page to see who's on it.");
      }
    });
  } catch (err) {
    const msg = err instanceof RuleError ? err.message : "Undo didn't work. Reload the page to see who's on it.";
    return { ok: false, message: msg, current: await spotNow(shiftId, drop) };
  }
  await audit(me.id, "signup.undo_by_owner", { shift: shiftId, dropped: drop, restored: restore });
  const now = await spotNow(shiftId, restore);
  return { ok: true, message: now ? `${now.name} is back on.` : "Spot is open again.", current: now };
}

// ---------- Edits on drafts ----------
async function draftOnly(eid: string, back: string) {
  const s = await db();
  const [e] = await s<{ published_at: Date | null; starts_on: string; ends_on: string }[]>`select published_at, starts_on::text, ends_on::text from portal_events where id = ${eid}`;
  if (!e) redirect("/account/admin/events");
  if (e.published_at) redirect(page(eid, { error: "Titles, roles, and times can be edited on drafts only for now." }));
  void back;
  return e;
}

async function roleByName(eid: string, name: string, description = "") {
  const s = await db();
  const [have] = await s<{ id: string }[]>`select id from portal_event_roles where event_id = ${eid} and lower(name) = lower(${name})`;
  if (have) return have.id;
  const [{ next }] = await s<{ next: number }[]>`select coalesce(max(sort), 0) + 1 as next from portal_event_roles where event_id = ${eid}`;
  const [r] = await s<{ id: string }[]>`insert into portal_event_roles (event_id, name, description, sort) values (${eid}, ${name}, ${description}, ${next}) returning id`;
  return r.id;
}

function shiftFields(fd: FormData, e: { starts_on: string; ends_on: string }) {
  const day = str(fd, "day", 10), start = str(fd, "start", 5), end = str(fd, "end", 5);
  if (!DAY_RE.test(day) || !TIME_RE.test(start) || !TIME_RE.test(end)) return { error: "Pick a day, a start time, and an end time." } as const;
  if (day < e.starts_on || day > e.ends_on) return { error: "Pick a day during the event." } as const;
  const a = azToDate(day, start), b = azToDate(day, end);
  if (!(b > a)) return { error: "The end time has to be after the start time." } as const;
  const role = str(fd, "role", 60);
  if (!role) return { error: "Give the shift a role." } as const;
  return { a, b, role, title: str(fd, "title", 60), note: str(fd, "note", 80), senior: fd.get("senior") === "on" } as const;
}

export async function saveShiftAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40)), sid = uid(str(fd, "shift", 40));
  if (!eid || !sid) redirect("/account/admin/events");
  const e = await draftOnly(eid, "");
  const f = shiftFields(fd, e);
  if ("error" in f) redirect(page(eid, { edit: sid, error: f.error! }) + `#shift-${sid}`);
  const s = await db();
  if (f.senior) {
    const [x] = await s<{ name: string }[]>`select u.name from portal_signups su join portal_users u on u.id = su.user_id
      where su.shift_id = ${sid} and su.status = 'active' and not u.senior limit 1`;
    if (x) redirect(page(eid, { edit: sid, error: `${x.name} isn't marked senior. Take them off the shift first, or leave "Senior crew only" off.` }) + `#shift-${sid}`);
  }
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const roleId = await roleByName(eid, f.role);
  await s`update portal_shifts set starts_at = ${f.a}, ends_at = ${f.b}, title = ${f.title || null}, role_id = ${roleId}, note = ${f.note}, senior_only = ${f.senior}
    where id = ${sid} and event_id = ${eid}`;
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  await audit(me.id, "shift.edited", { event: eid, shift: sid });
  redirect(page(eid, { ok: "Shift saved." }) + `#shift-${sid}`);
}

export async function addShiftAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  const s = await db();
  const [e] = await s<{ starts_on: string; ends_on: string }[]>`select starts_on::text, ends_on::text from portal_events where id = ${eid}`;
  if (!e) redirect("/account/admin/events");
  const f = shiftFields(fd, e);
  if ("error" in f) redirect(page(eid, { add: "1", error: f.error! }) + "#add-shift");
  const slots = Math.max(1, Math.min(50, Number(str(fd, "slots", 3)) || 1));
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const roleId = await roleByName(eid, f.role);
  const [row] = await s<{ id: string }[]>`insert into portal_shifts (event_id, starts_at, ends_at, job, slots, senior_only, title, role_id, note)
    values (${eid}, ${f.a}, ${f.b}, ${f.role}, ${slots}, ${f.senior}, ${f.title || null}, ${roleId}, ${f.note}) returning id`;
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  await audit(me.id, "shifts.added", { event: eid, count: 1 });
  redirect(page(eid, { ok: "Shift added." }) + `#shift-${row.id}`);
}

export async function saveRoleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  await draftOnly(eid, "");
  const was = str(fd, "was", 60), name = str(fd, "name", 60), description = str(fd, "description", 200);
  if (!name) redirect(page(eid, { roles: "edit", error: "A role needs a name." }) + "#roles");
  const s = await db();
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const [r] = await s<{ id: string }[]>`select id from portal_event_roles where event_id = ${eid} and lower(name) = lower(${was})`;
  if (!r) redirect(page(eid, { roles: "edit", error: "That role is gone. Reload the page." }) + "#roles");
  const [dupe] = await s`select 1 from portal_event_roles where event_id = ${eid} and lower(name) = lower(${name}) and id <> ${r.id}`;
  if (dupe) redirect(page(eid, { roles: "edit", error: `There's already a role called ${name}.` }) + "#roles");
  await s`update portal_event_roles set name = ${name}, description = ${description} where id = ${r.id}`;
  await audit(me.id, "role.saved", { event: eid, role: r.id });
  redirect(page(eid, { roles: "edit", ok: `${name} saved.` }) + "#roles");
}

export async function addRoleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  await draftOnly(eid, "");
  const name = str(fd, "name", 60), description = str(fd, "description", 200);
  if (!name) redirect(page(eid, { roles: "edit", error: "A role needs a name." }) + "#roles");
  const s = await db();
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const [dupe] = await s`select 1 from portal_event_roles where event_id = ${eid} and lower(name) = lower(${name})`;
  if (dupe) redirect(page(eid, { roles: "edit", error: `There's already a role called ${name}.` }) + "#roles");
  await roleByName(eid, name, description);
  await audit(me.id, "role.added", { event: eid });
  redirect(page(eid, { roles: "edit", ok: `${name} added.` }) + "#roles");
}

export async function deleteRoleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  await draftOnly(eid, "");
  const s = await db();
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const name = str(fd, "was", 60);
  const [r] = await s<{ id: string; used: number }[]>`select id, (select count(*)::int from portal_shifts where role_id = r.id) as used
    from portal_event_roles r where event_id = ${eid} and lower(name) = lower(${name})`;
  if (!r) redirect(page(eid, { roles: "edit" }) + "#roles");
  if (r.used) redirect(page(eid, { roles: "edit", error: `${r.used} shift${r.used > 1 ? "s" : ""} still use ${name}. Give ${r.used > 1 ? "them" : "it"} another role first.` }) + "#roles");
  await s`delete from portal_event_roles where id = ${r.id}`;
  await audit(me.id, "role.deleted", { event: eid, role: r.id });
  redirect(page(eid, { roles: "edit", ok: `${name} removed.` }) + "#roles");
}

// ---------- Titles (Senior Event Host, Event Host, ...) ----------
export async function saveTitleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  await draftOnly(eid, "");
  const was = str(fd, "was", 60), name = str(fd, "name", 60);
  if (!name) redirect(page(eid, { roles: "edit", error: "A title needs a name." }) + "#titles");
  const s = await db();
  await s.begin(async (tx) => {
    await ensureRoles(tx, eid);
    const [t] = await tx<{ id: string }[]>`select id from portal_event_titles where event_id = ${eid} and name = ${was}`;
    if (!t) return;
    const [dupe] = await tx`select 1 from portal_event_titles where event_id = ${eid} and lower(name) = lower(${name}) and id <> ${t.id}`;
    if (dupe) throw new RuleError(`There's already a title called ${name}.`);
    await tx`update portal_event_titles set name = ${name} where id = ${t.id}`;
    await tx`update portal_shifts set title = ${name} where event_id = ${eid} and title = ${was}`;
  }).catch((err) => { if (err instanceof RuleError) redirect(page(eid, { roles: "edit", error: err.message }) + "#titles"); throw err; });
  await audit(me.id, "title.saved", { event: eid });
  redirect(page(eid, { roles: "edit", ok: `${name} saved.` }) + "#titles");
}

export async function addTitleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  await draftOnly(eid, "");
  const name = str(fd, "name", 60);
  if (!name) redirect(page(eid, { roles: "edit", error: "A title needs a name." }) + "#titles");
  const s = await db();
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const [dupe] = await s`select 1 from portal_event_titles where event_id = ${eid} and lower(name) = lower(${name})`;
  if (dupe) redirect(page(eid, { roles: "edit", error: `There's already a title called ${name}.` }) + "#titles");
  const [{ next }] = await s<{ next: number }[]>`select coalesce(max(sort), 0) + 1 as next from portal_event_titles where event_id = ${eid}`;
  await s`insert into portal_event_titles (event_id, name, sort) values (${eid}, ${name}, ${next})`;
  await audit(me.id, "title.added", { event: eid });
  redirect(page(eid, { roles: "edit", ok: `${name} added.` }) + "#titles");
}

export async function deleteTitleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  await draftOnly(eid, "");
  const name = str(fd, "was", 60);
  const s = await db();
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const [{ used }] = await s<{ used: number }[]>`select count(*)::int as used from portal_shifts where event_id = ${eid} and title = ${name}`;
  if (used) redirect(page(eid, { roles: "edit", error: `${used} shift${used > 1 ? "s" : ""} still use ${name}. Give ${used > 1 ? "them" : "it"} another title first.` }) + "#titles");
  await s`delete from portal_event_titles where event_id = ${eid} and name = ${name}`;
  await audit(me.id, "title.deleted", { event: eid });
  redirect(page(eid, { roles: "edit", ok: `${name} removed.` }) + "#titles");
}
