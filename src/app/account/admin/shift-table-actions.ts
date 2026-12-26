"use server";

import { ensureCrewTitle } from "@/lib/portal/crew-titles";
import { isSeniorGuard } from "@/lib/portal/shifts";
import { flashQuery } from "@/lib/portal/flash";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { audit } from "@/lib/portal/audit";
import { siteUrl } from "@/lib/portal/request";
import { RuleError, signUpForShift } from "@/lib/portal/shifts";
import { confirmShift, shiftMoved } from "@/lib/portal/notify";
import { azToDate } from "@/lib/portal/time";
import { ensureRoles } from "@/lib/portal/roles";
import { parseMoney } from "@/lib/portal/pay";

const UUID = /^[0-9a-f-]{36}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{1,2}:\d{2}$/;
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const uid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : "");
// A save's result page gets a fresh "n" each time. Without it, saving the same thing twice returned to an
// address the browser had already shown, and the page could sit on the old form for a while.
const page = (eid: string, q: Record<string, string> = {}) => {
  const all = q.ok || q.error ? { ...q, n: Date.now().toString(36) } : q;
  return `/account/admin/events/${eid}${Object.keys(all).length ? "?" + flashQuery(all) : ""}`;
};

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
    let putBack = true;
    if (before) await s`update portal_signups set status = 'active', dropped_at = null where id = ${before.signupId}`.catch((e2) => { putBack = false; console.error(e2); });
    if (before && !putBack) return { ok: false, message: `That didn't save, and ${before.name} couldn't go back on: their title can't take this shift now.`, current: null };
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
    const msg = err instanceof RuleError ? err.message : isSeniorGuard(err) ? "Undo didn't work: their title can't take this shift now." : "Undo didn't work. Reload the page to see who's on it.";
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
  return { a, b, role, title: str(fd, "title", 60), note: str(fd, "note", 80) } as const;
}

export async function saveShiftAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40)), sid = uid(str(fd, "shift", 40));
  if (!eid || !sid) redirect("/account/admin/events");
  const s = await db();
  // Shifts can be edited on drafts and published events. Roles and titles lists stay draft-only.
  const [e] = await s<{ title: string; location: string; published_at: Date | null; starts_on: string; ends_on: string }[]>`
    select title, location, published_at, starts_on::text, ends_on::text from portal_events where id = ${eid}`;
  if (!e) redirect("/account/admin/events");
  const back = (error: string) => redirect(page(eid, { edit: sid, error, at: `shift-${sid}` }));
  const f = shiftFields(fd, e);
  if ("error" in f) back(f.error!);
  const ok = f as Exclude<typeof f, { error: string }>;
  const [old] = await s<{ starts_at: Date; ends_at: Date; senior_only: boolean }[]>`select starts_at, ends_at, senior_only from portal_shifts where id = ${sid} and event_id = ${eid}`;
  if (!old) redirect(page(eid, { error: "That shift is gone." }));
  // The title sets who can take the shift. Say who on it has a title that can't take the new one, before saving.
  const newTitle = ok.title || (old.senior_only ? "Senior Event Host" : "Event Host");
  const [x] = await s<{ name: string }[]>`select u.name from portal_signups su join portal_users u on u.id = su.user_id
    where su.shift_id = ${sid} and su.status = 'active' and not exists (select 1 from portal_title_rights r
      join portal_crew_titles ct on ct.id = r.takes where r.holder = u.title_id and lower(ct.name) = lower(${newTitle})) limit 1`;
  if (x) back(`${x.name}'s title can't take ${newTitle} shifts. Take them off the shift, or tick that box in the crew list's title table first.`);
  const moved = +new Date(old.starts_at) !== +ok.a || +new Date(old.ends_at) !== +ok.b;
  if (moved) {
    // Nobody on this shift may end up on two shifts at once.
    const [clash] = await s<{ name: string }[]>`
      select u.name from portal_signups su join portal_users u on u.id = su.user_id
      where su.shift_id = ${sid} and su.status = 'active' and exists (
        select 1 from portal_signups o join portal_shifts osh on osh.id = o.shift_id
        where o.user_id = su.user_id and o.status = 'active' and o.shift_id <> ${sid}
          and osh.starts_at < ${ok.b} and osh.ends_at > ${ok.a}) limit 1`;
    if (clash) back(`${clash.name} has another shift at that time. Move them off one of the shifts first.`);
  }
  try {
    await s.begin(async (tx) => { await ensureRoles(tx, eid); });
    const roleId = await roleByName(eid, ok.role);
    await s`update portal_shifts set starts_at = ${ok.a}, ends_at = ${ok.b}, title = ${ok.title || null}, role_id = ${roleId}, note = ${ok.note}
      where id = ${sid} and event_id = ${eid}`;
    await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  } catch (err) {
    if (isSeniorGuard(err)) back("Someone on this shift has a title that can't take it. Take them off the shift, or tick that box in the crew list's title table first. Nothing was saved.");
    throw err;
  }
  let told = 0;
  if (moved && e.published_at) {
    const people = await s<{ id: string; email: string; name: string; job: string }[]>`
      select su.id, u.email, u.name, portal_job_label(su.shift_id) as job from portal_signups su join portal_users u on u.id = su.user_id
      where su.shift_id = ${sid} and su.status = 'active'`;
    const base = await siteUrl();
    for (const p of people) {
      await shiftMoved({ to: p.email, name: p.name, signupId: p.id, eventTitle: e.title, job: p.job, location: e.location,
        oldStart: new Date(old.starts_at), oldEnd: new Date(old.ends_at), start: ok.a, end: ok.b, base }).catch(console.error);
      told++;
    }
  }
  await audit(me.id, "shift.edited", { event: eid, shift: sid, moved, told });
  redirect(page(eid, { ok: told ? `Shift saved. ${told} ${told > 1 ? "people were" : "person was"} emailed the new time.` : "Shift saved.", at: `shift-${sid}` }));
}

export async function addShiftAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  const s = await db();
  const [e] = await s<{ starts_on: string; ends_on: string }[]>`select starts_on::text, ends_on::text from portal_events where id = ${eid}`;
  if (!e) redirect("/account/admin/events");
  const f = shiftFields(fd, e);
  if ("error" in f) redirect(page(eid, { add: "1", error: f.error!, at: "add-shift" }));
  const slots = Math.max(1, Math.min(50, Number(str(fd, "slots", 3)) || 1));
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const roleId = await roleByName(eid, f.role);
  const [row] = await s<{ id: string }[]>`insert into portal_shifts (event_id, starts_at, ends_at, job, slots, senior_only, title, role_id, note)
    values (${eid}, ${f.a}, ${f.b}, ${f.role}, ${slots}, false, ${f.title || null}, ${roleId}, ${f.note}) returning id`;
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  await audit(me.id, "shifts.added", { event: eid, count: 1 });
  redirect(page(eid, { ok: "Shift added.", at: `shift-${row.id}` }));
}

export async function saveRoleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  const { published } = await eventState(eid);
  const back = (q: Record<string, string>) => redirect(page(eid, { roles: "edit", ...q, at: "roles" }));
  const was = str(fd, "was", 60), name = str(fd, "name", 60), description = str(fd, "description", 200);
  const bump = parseMoney(str(fd, "bump", 12));
  if (!name) back({ error: "A role needs a name." });
  if (bump === "bad") back({ error: "Enter the extra pay as dollars per hour, like 2 or 2.50." });
  const s = await db();
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const [r] = await s<{ id: string; name: string; description: string }[]>`select id, name, description from portal_event_roles where event_id = ${eid} and lower(name) = lower(${was})`;
  if (!r) back({ error: "That role is gone. Reload the page." });
  if (published && (name !== r.name || description !== r.description)) back({ error: "Role names and descriptions can be changed while an event is a draft. Extra pay can be changed any time." });
  const [dupe] = await s`select 1 from portal_event_roles where event_id = ${eid} and lower(name) = lower(${name}) and id <> ${r.id}`;
  if (dupe) back({ error: `There's already a role called ${name}.` });
  await s`update portal_event_roles set name = ${name}, description = ${description}, pay_bump_cents = ${bump as number | null} where id = ${r.id}`;
  await audit(me.id, "role.saved", { event: eid, role: r.id });
  back({ ok: `${name} saved.` });
}

export async function addRoleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  await eventState(eid);
  const name = str(fd, "name", 60), description = str(fd, "description", 200);
  const bump = parseMoney(str(fd, "bump", 12));
  if (bump === "bad") redirect(page(eid, { roles: "edit", error: "Enter the extra pay as dollars per hour, like 2 or 2.50.", at: "roles" }));
  if (!name) redirect(page(eid, { roles: "edit", error: "A role needs a name.", at: "roles" }));
  const s = await db();
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const [dupe] = await s`select 1 from portal_event_roles where event_id = ${eid} and lower(name) = lower(${name})`;
  if (dupe) redirect(page(eid, { roles: "edit", error: `There's already a role called ${name}.`, at: "roles" }));
  const rid = await roleByName(eid, name, description);
  await s`update portal_event_roles set pay_bump_cents = ${bump as number | null} where id = ${rid}`;
  await audit(me.id, "role.added", { event: eid });
  redirect(page(eid, { roles: "edit", ok: `${name} added.`, at: "roles" }));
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
  if (!r) redirect(page(eid, { roles: "edit", at: "roles" }));
  if (r.used) redirect(page(eid, { roles: "edit", error: `${r.used} shift${r.used > 1 ? "s" : ""} still use ${name}. Give ${r.used > 1 ? "them" : "it"} another role first.`, at: "roles" }));
  await s`delete from portal_event_roles where id = ${r.id}`;
  await audit(me.id, "role.deleted", { event: eid, role: r.id });
  redirect(page(eid, { roles: "edit", ok: `${name} removed.`, at: "roles" }));
}

// ---------- Titles (Senior Event Host, Event Host, ...) ----------
async function eventState(eid: string) {
  const s = await db();
  const [e] = await s<{ published_at: Date | null }[]>`select published_at from portal_events where id = ${eid}`;
  if (!e) redirect("/account/admin/events");
  return { published: !!e.published_at };
}

export async function saveTitleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  const { published } = await eventState(eid);
  const back = (q: Record<string, string>) => redirect(page(eid, { titles: "edit", ...q, at: "titles" }));
  const was = str(fd, "was", 60), name = str(fd, "name", 60) || was;
  const pay = parseMoney(str(fd, "pay", 12));
  if (pay === "bad") back({ error: "Enter pay as dollars per hour, like 18 or 18.50." });
  if (published && name !== was) back({ error: "Title names can be changed while an event is a draft. Pay can be changed any time." });
  const s = await db();
  await s.begin(async (tx) => {
    await ensureRoles(tx, eid);
    const [t] = await tx<{ id: string }[]>`select id from portal_event_titles where event_id = ${eid} and name = ${was}`;
    if (!t) throw new RuleError("That title is gone. Reload the page.");
    const [dupe] = await tx`select 1 from portal_event_titles where event_id = ${eid} and lower(name) = lower(${name}) and id <> ${t.id}`;
    if (dupe) throw new RuleError(`There's already a title called ${name}.`);
    await tx`update portal_event_titles set name = ${name}, pay_cents = ${pay as number | null} where id = ${t.id}`;
    if (name !== was) {
      // A renamed title new to the crew list can be taken by the same titles as before. One already on the list keeps its own boxes.
      const [had] = await tx`select 1 from portal_crew_titles where lower(name) = lower(${name})`;
      await ensureCrewTitle(tx, name);
      if (!had) await tx`insert into portal_title_rights (holder, takes)
        select r.holder, n.id from portal_title_rights r join portal_crew_titles w on w.id = r.takes and lower(w.name) = lower(${was})
        join portal_crew_titles n on lower(n.name) = lower(${name}) on conflict do nothing`;
      const [x] = await tx<{ name: string }[]>`select u.name from portal_signups su join portal_shifts sh on sh.id = su.shift_id join portal_users u on u.id = su.user_id
        where sh.event_id = ${eid} and sh.title = ${was} and su.status = 'active' and not exists (select 1 from portal_title_rights r
          join portal_crew_titles ct on ct.id = r.takes where r.holder = u.title_id and lower(ct.name) = lower(${name})) limit 1`;
      if (x) throw new RuleError(`${x.name} is on a ${was} shift, and their title can't take ${name} shifts. Change that in the crew list's title table, or take them off first. Nothing was saved.`);
      await tx`update portal_shifts set title = ${name} where event_id = ${eid} and title = ${was}`;
    }
  }).catch((err) => {
    if (err instanceof RuleError) back({ error: err.message });
    if (isSeniorGuard(err)) back({ error: "That would leave someone on a shift their title can't take. Nothing was saved." });
    throw err;
  });
  await audit(me.id, "title.saved", { event: eid });
  back({ ok: `${name} saved.` });
}

export async function addTitleAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uid(str(fd, "event", 40));
  if (!eid) redirect("/account/admin/events");
  await eventState(eid);
  const back = (q: Record<string, string>) => redirect(page(eid, { titles: "edit", ...q, at: "titles" }));
  const name = str(fd, "name", 60);
  const pay = parseMoney(str(fd, "pay", 12));
  if (!name) back({ error: "A title needs a name." });
  if (pay === "bad") back({ error: "Enter pay as dollars per hour, like 18 or 18.50." });
  const s = await db();
  await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  const [dupe] = await s`select 1 from portal_event_titles where event_id = ${eid} and lower(name) = lower(${name})`;
  if (dupe) back({ error: `There's already a title called ${name}.` });
  const [{ next }] = await s<{ next: number }[]>`select coalesce(max(sort), 0) + 1 as next from portal_event_titles where event_id = ${eid}`;
  await s`insert into portal_event_titles (event_id, name, sort, pay_cents) values (${eid}, ${name}, ${next}, ${pay as number | null})`;
  await s.begin(async (tx) => { await ensureCrewTitle(tx, name); });
  await audit(me.id, "title.added", { event: eid });
  back({ ok: `${name} added.` });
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
  if (used) redirect(page(eid, { titles: "edit", error: `${used} shift${used > 1 ? "s" : ""} still use ${name}. Give ${used > 1 ? "them" : "it"} another title first.`, at: "titles" }));
  await s`delete from portal_event_titles where event_id = ${eid} and name = ${name}`;
  await audit(me.id, "title.deleted", { event: eid });
  redirect(page(eid, { titles: "edit", ok: `${name} removed.`, at: "titles" }));
}
