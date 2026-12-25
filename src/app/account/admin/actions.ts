"use server";

import { flashQuery } from "@/lib/portal/flash";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { sha256, randomToken } from "@/lib/portal/crypto";
import { audit } from "@/lib/portal/audit";
import { sendMail, sendMany, mailConfigured } from "@/lib/portal/mail";
import { siteUrl } from "@/lib/portal/request";
import { decideRequest, RuleError, signUpForShift } from "@/lib/portal/shifts";
import { announceEvent, eventCrewEmails, confirmShift } from "@/lib/portal/notify";
import { addToEvent } from "@/lib/portal/invites";
import { importEvent } from "@/lib/portal/event-file";
import { azToDate, fmtRange } from "@/lib/portal/time";
import { ensureRoles } from "@/lib/portal/roles";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
// Ids are checked for shape; anything else becomes an id that matches nothing.
const id = (fd: FormData, k: string) => { const v = str(fd, k, 40); return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v) ? v : "00000000-0000-0000-0000-000000000000"; };
const on = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
function go(path: string, msg: { error?: string; ok?: string }): never {
  redirect(`${path}?${flashQuery({ ...(msg as Record<string, string>), n: Date.now().toString(36) })}`);
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{1,2}:\d{2}$/;

// ---------- People ----------
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const peoplePage = (eid: string) => `/account/admin/events/${eid}/people`;

/** Invites someone new to the crew list, and to this event. They set up an account from the email. */
export async function inviteAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  if (!UUID_RE.test(eid)) go("/account/admin/events", { error: "Open an event first." });
  const back = peoplePage(eid);
  const email = str(fd, "email", 160).toLowerCase();
  const name = str(fd, "name", 80);
  const senior = on(fd, "senior");
  if (!EMAIL_RE.test(email)) go(back, { error: "Enter a valid email." });
  const s = await db();
  const [e] = await s<{ title: string }[]>`select title from portal_events where id = ${eid}`;
  if (!e) go("/account/admin/events", { error: "That event is gone." });
  const [u] = await s<{ id: string; status: string; role: string }[]>`select id, status, role from portal_users where email = ${email}`;
  if (u && u.status === "active") go(back, { error: "That person already has an account. Tick them under Invite from your crew." });
  await s`update portal_tokens set used_at = now() where email = ${email} and kind = 'invite' and used_at is null`;
  const token = randomToken(32);
  await s`insert into portal_tokens (token_hash, kind, email, role, senior, created_by, expires_at, event_id)
          values (${sha256(token)}, 'invite', ${email}, 'staff', ${senior}, ${me.id}, now() + interval '7 days', ${eid})`;
  const link = `${await siteUrl()}/account/invite?token=${token}`;
  await sendMail({ to: email, subject: `You're invited to work ${e.title}`,
    text: `Hi${name ? " " + name : ""},\n\nYou've been invited to work ${e.title} with Altered Combat. Set up your staff portal account to see the shifts and sign up:\n${link}\n\nThis link works once, for 7 days.` });
  await audit(me.id, "invite.sent", { email, senior, event: eid });
  if (!mailConfigured()) {
    (await cookies()).set("ac_invite_link", link, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: back, maxAge: 120 });
    go(back, { ok: `Invite made for ${email}. Email isn't set up yet, so copy the link below and send it yourself.` });
  }
  go(back, { ok: `Invite sent to ${email}.` });
}

/** Adds people from the crew list to this event. On a published event, the ticked box emails them now. */
export async function addCrewToEventAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  if (!UUID_RE.test(eid)) go("/account/admin/events", { error: "Open an event first." });
  const ids = [...new Set(fd.getAll("user").map((v) => String(v).slice(0, 40)))].filter((x) => UUID_RE.test(x)).slice(0, 500);
  if (!ids.length) go(peoplePage(eid), { error: "Tick at least one person." });
  const added = await addToEvent(eid, ids, me.id);
  const sent = added.length && on(fd, "email") ? await announceEvent(eid, await siteUrl(), { onlyUsers: added }) : 0;
  await audit(me.id, "event.crew_added", { event: eid, people: added.length, emailed: sent });
  go(peoplePage(eid), { ok: `${added.length} added to this event${sent ? `, and ${sent} emailed` : ""}.` });
}

/** Takes someone off this event. Not while they're on one of its shifts. */
export async function removeCrewFromEventAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  const uid = id(fd, "user");
  const s = await db();
  const busy = await s`select 1 from portal_signups su join portal_shifts sh on sh.id = su.shift_id where sh.event_id = ${eid} and su.user_id = ${uid} and su.status = 'active'
    union select 1 from portal_event_crew where event_id = ${eid} and user_id = ${uid}`;
  if (busy.length) go(peoplePage(eid), { error: "They're on this event's shifts. Take them off the shifts first." });
  await s`delete from portal_event_invites where event_id = ${eid} and user_id = ${uid}`;
  // A swap they'd offered to take at this event goes back to open.
  await s`update portal_requests r set status = 'open', to_user = null from portal_signups su join portal_shifts sh on sh.id = su.shift_id
    where r.signup_id = su.id and sh.event_id = ${eid} and r.to_user = ${uid} and r.status = 'accepted'`;
  await audit(me.id, "event.crew_removed", { event: eid, user: uid });
  go(peoplePage(eid), { ok: "Taken off this event." });
}

export async function cancelInviteAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  const [t] = await s<{ event_id: string | null }[]>`update portal_tokens set used_at = now() where token_hash = ${str(fd, "token", 80)} and kind = 'invite' and used_at is null returning event_id`;
  await audit(me.id, "invite.cancelled");
  go(t?.event_id ? peoplePage(t.event_id) : "/account/admin/people", { ok: "Invite cancelled." });
}

/** Any invite still waiting for this person stops working once their account status changes. */
async function cancelInvitesFor(userId: string) {
  const s = await db();
  await s`update portal_tokens set used_at = now() where kind = 'invite' and used_at is null
          and email = (select email from portal_users where id = ${userId})`;
}

export async function approveAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  const [u] = await s<{ id: string; email: string; name: string; signup_event_id: string | null }[]>`
    update portal_users set status = 'active', role = 'staff', senior = ${on(fd, "senior")}, updated_at = now()
    where id = ${id(fd, "user")} and status = 'pending' returning id, email, name, signup_event_id`;
  if (!u) go("/account/admin/people", { error: "That account was already handled." });
  // Someone who signed up through an event's link joins that event.
  if (u.signup_event_id) await addToEvent(u.signup_event_id, [u.id], me.id);
  await cancelInvitesFor(u.id);
  await audit(me.id, "user.approved", { user: u.id, senior: on(fd, "senior") });
  await sendMail({ to: u.email, subject: "You're in: Altered Combat staff portal", text: `Hi ${u.name},\n\nYour account is approved. Sign in to see upcoming events and sign up for shifts:\n${await siteUrl()}/account/login` }).catch(console.error);
  go("/account/admin/people", { ok: `${u.name} is approved as staff.` });
}

export async function declineAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  await s`update portal_users set status = 'declined', updated_at = now() where id = ${id(fd, "user")} and status in ('pending','unverified')`;
  await s`delete from portal_sessions where user_id = ${id(fd, "user")}`;
  await cancelInvitesFor(id(fd, "user"));
  await audit(me.id, "user.declined", { user: id(fd, "user") });
  go("/account/admin/people", { ok: "Sign-up declined." });
}

export async function updatePersonAction(fd: FormData) {
  const me = await requireUser("owner");
  const uid = id(fd, "user");
  if (uid === me.id) go("/account/admin/people", { error: "You can't change your own owner account here." });
  const s = await db();
  const status = str(fd, "status", 20) === "inactive" ? "inactive" : "active";
  await s`update portal_users set senior = ${on(fd, "senior")}, status = ${status}, updated_at = now()
          where id = ${uid} and role <> 'owner' and status in ('active','inactive')`;
  if (status === "inactive") await s`delete from portal_sessions where user_id = ${uid}`;
  await cancelInvitesFor(uid);
  await audit(me.id, "user.updated", { user: uid, senior: on(fd, "senior"), status });
  go("/account/admin/people", { ok: "Saved." });
}

export async function signOutPersonAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  await s`delete from portal_sessions where user_id = ${id(fd, "user")} and user_id <> ${me.id}`;
  await s`delete from portal_trusted_devices where user_id = ${id(fd, "user")} and user_id <> ${me.id}`;
  await audit(me.id, "user.signed_out", { user: id(fd, "user") });
  go("/account/admin/people", { ok: "Signed out on every device." });
}

export async function resetTwoStepAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  const [u] = await s<{ id: string; name: string; email: string }[]>`
    update portal_users set totp_enabled = false, totp_secret_enc = null, recovery_codes = '{}', updated_at = now()
    where id = ${id(fd, "user")} and id <> ${me.id} and role <> 'owner' and totp_enabled = true
    returning id, name, email`;
  if (!u) go("/account/admin/people", { error: "Nothing to reset for that person." });
  await s`delete from portal_sessions where user_id = ${u.id}`;
  await s`delete from portal_trusted_devices where user_id = ${u.id}`;
  await audit(me.id, "user.two_step_reset", { user: u.id });
  await sendMail({ to: u.email, subject: "Your two-step sign-in was reset", text: `Hi ${u.name},\n\nYour two-step sign-in for the Altered Combat staff portal was turned off, and you were signed out everywhere. Sign in with your password, and you can turn two-step back on from your account page.\n\n${await siteUrl()}/account/login` }).catch(console.error);
  go("/account/admin/people", { ok: `Two-step sign-in reset for ${u.name}. They can sign in with their password now.` });
}

// ---------- Requests ----------
export async function decideAction(fd: FormData) {
  const me = await requireUser("owner");
  const approve = str(fd, "decision", 10) === "approve";
  try {
    const r = await decideRequest(id(fd, "request"), approve);
    await audit(me.id, approve ? "request.approved" : "request.declined", { request: r.id, kind: r.kind });
    const s = await db();
    const [info] = await s<{ title: string; job: string; starts_at: Date; ends_at: Date }[]>`
      select e.title, portal_job_label(sh.id) as job, sh.starts_at, sh.ends_at from portal_shifts sh join portal_events e on e.id = sh.event_id where sh.id = ${r.shift_id}`;
    const people = await s<{ id: string; email: string; name: string }[]>`select id, email, name from portal_users where id in ${s([r.from_user, r.to_user ?? r.from_user])}`;
    const what = `${info.title}, ${info.job}, ${fmtRange(info.starts_at, info.ends_at)}`;
    await sendMany(people.map((p) => ({
      to: p.email,
      subject: approve ? `Approved: ${r.kind === "drop" ? "your drop" : "shift swap"}` : `Not approved: ${r.kind === "drop" ? "your drop" : "shift swap"}`,
      text: approve
        ? (r.kind === "drop" ? `Hi ${p.name},\n\nYour drop is approved. You're off: ${what}.`
          : p.id === r.from_user ? `Hi ${p.name},\n\nThe swap is approved. You're off: ${what}.` : `Hi ${p.name},\n\nThe swap is approved. You're on: ${what}.`)
        : `Hi ${p.name},\n\nThis change wasn't approved, so the shift stays as it was: ${what}.`,
    })));
  } catch (e) {
    if (e instanceof RuleError) go("/account/admin", { error: e.message });
    throw e;
  }
  go("/account/admin", { ok: approve ? "Approved." : "Declined." });
}

// ---------- Events ----------
function eventFields(fd: FormData) {
  const starts_on = str(fd, "starts_on", 10);
  const ends_on = str(fd, "ends_on", 10) || starts_on;
  const mode = ["shift", "event", "both"].includes(str(fd, "signup_mode")) ? str(fd, "signup_mode") : "shift";
  const maxCrew = Number(str(fd, "max_crew", 5)) || null;
  return {
    title: str(fd, "title", 120), location: str(fd, "location", 200), details: str(fd, "details", 4000),
    starts_on, ends_on, signup_mode: mode, max_crew: maxCrew,
    min_hours: Math.max(0, Number(str(fd, "min_hours", 6)) || 0),
    drop_cutoff_hours: Math.max(0, Math.round(Number(str(fd, "drop_cutoff_hours", 5)) || 72)),
    signups_close_on: DAY_RE.test(str(fd, "signups_close_on", 10)) ? str(fd, "signups_close_on", 10) : null,
  };
}

export async function createEventAction(fd: FormData) {
  const me = await requireUser("owner");
  const f = eventFields(fd);
  if (!f.title || !DAY_RE.test(f.starts_on) || !DAY_RE.test(f.ends_on) || f.ends_on < f.starts_on) go("/account/admin/events/new", { error: "Enter a title and valid start and end dates." });
  const s = await db();
  const [e] = await s<{ id: string }[]>`insert into portal_events ${s(f)} returning id`;
  // Every new event starts by asking T-shirt size. Remove it or add more under Crew questions.
  await s`insert into portal_questions (label, kind, choices, required, sort, event_id)
    values ('T-shirt size', 'choice', array['XS','S','M','L','XL','2XL','3XL'], true, 1, ${e.id})`;
  await audit(me.id, "event.created", { event: e.id });
  go(`/account/admin/events/${e.id}`, { ok: "Event saved as a draft. Add shifts and invite people, then publish." });
}

/** Makes a draft event from an event file downloaded from another copy of the portal. No people come with it. */
export async function importEventAction(fd: FormData) {
  const me = await requireUser("owner");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) go("/account/admin/events/new", { error: "Pick the event file first." });
  if (file.size > 1_000_000) go("/account/admin/events/new", { error: "That file is too big to be an event file." });
  const r = await importEvent(await file.text());
  if ("error" in r) go("/account/admin/events/new", { error: r.error });
  await audit(me.id, "event.imported", { event: r.id });
  go(`/account/admin/events/${r.id}`, { ok: "Event copied in as a draft, with its shifts, titles and pay, roles, questions, and notices. Invite the crew, then publish." });
}

export async function updateEventAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  const f = eventFields(fd);
  if (!f.title || !DAY_RE.test(f.starts_on) || !DAY_RE.test(f.ends_on) || f.ends_on < f.starts_on) go(`/account/admin/events/${eid}`, { error: "Enter a title and valid start and end dates." });
  const s = await db();
  await s`update portal_events set ${s(f)} where id = ${eid}`;
  await audit(me.id, "event.updated", { event: eid });
  go(`/account/admin/events/${eid}`, { ok: "Event saved." });
}

/** One shift per line: date, start, end, job, slots, senior (optional). Example: 2027-01-15, 09:00, 15:00, Arena marshal, 2, senior */
export async function addShiftsAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  const lines = str(fd, "lines", 20000).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: { event_id: string; starts_at: Date; ends_at: Date; job: string; slots: number; senior_only: boolean }[] = [];
  for (const [i, line] of lines.entries()) {
    const [day, start, end, job, slots, senior] = line.split(",").map((p) => p.trim());
    if (!DAY_RE.test(day || "") || !TIME_RE.test(start || "") || !TIME_RE.test(end || "")) go(`/account/admin/events/${eid}`, { error: `Line ${i + 1} isn't in the right format.` });
    const a = azToDate(day, start);
    let b = azToDate(day, end);
    if (b <= a) b = new Date(b.getTime() + 86400_000); // ends after midnight
    rows.push({ event_id: eid, starts_at: a, ends_at: b, job: (job || "Crew").slice(0, 120), slots: Math.max(1, Math.min(50, Number(slots) || 1)), senior_only: /^(senior|yes|y|true|1)$/i.test(senior || "") });
  }
  if (!rows.length) go(`/account/admin/events/${eid}`, { error: "Add at least one line." });
  const s = await db();
  await s`insert into portal_shifts ${s(rows)}`;
  const [stored] = await s`select 1 from portal_event_roles where event_id = ${eid} limit 1`;
  if (stored) await s.begin(async (tx) => { await ensureRoles(tx, eid); });
  await audit(me.id, "shifts.added", { event: eid, count: rows.length });
  go(`/account/admin/events/${eid}`, { ok: `${rows.length} shift${rows.length > 1 ? "s" : ""} added.` });
}

export async function deleteShiftAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  const s = await db();
  const [busy] = await s`select 1 from portal_signups where shift_id = ${id(fd, "shift")} and status = 'active'`;
  if (busy) go(`/account/admin/events/${eid}`, { error: "Someone is signed up for that shift. Remove them first." });
  await s`delete from portal_shifts where id = ${id(fd, "shift")} and event_id = ${eid}`;
  await audit(me.id, "shift.deleted", { event: eid, shift: id(fd, "shift") });
  go(`/account/admin/events/${eid}`, { ok: "Shift removed." });
}

export async function removeFromShiftAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  const s = await db();
  await s`update portal_signups set status = 'dropped', dropped_at = now() where id = ${id(fd, "signup")} and status = 'active'`;
  await audit(me.id, "signup.removed_by_owner", { signup: id(fd, "signup") });
  go(`/account/admin/events/${eid}`, { ok: "Removed from the shift." });
}

export async function assignAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  const s = await db();
  const [u] = await s<{ id: string; email: string; name: string; phone: string; role: "staff" | "owner"; status: "active"; senior: boolean; totp_enabled: boolean; sms_consent: boolean }[]>`
    select id, email, name, phone, role, status, senior, totp_enabled, sms_consent from portal_users where id = ${id(fd, "user")} and status = 'active' and role in ('staff','owner')`;
  if (!u) go(`/account/admin/events/${eid}`, { error: "Pick an active crew member." });
  try {
    const { signupId, shift } = await signUpForShift(u, id(fd, "shift"), true);
    await audit(me.id, "signup.added_by_owner", { shift: shift.id, user: u.id });
    const [e] = await s<{ title: string; location: string }[]>`select title, location from portal_events where id = ${eid}`;
    await confirmShift({ to: u.email, name: u.name, signupId, eventTitle: e.title, job: shift.job, location: e.location, start: new Date(shift.starts_at), end: new Date(shift.ends_at), base: await siteUrl() }).catch(console.error);
  } catch (err) {
    if (err instanceof RuleError) go(`/account/admin/events/${eid}`, { error: err.message });
    throw err;
  }
  go(`/account/admin/events/${eid}`, { ok: `${u.name} added to the shift.` });
}

export async function publishAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  const s = await db();
  if (str(fd, "publish") === "no") {
    await s`update portal_events set published_at = null where id = ${eid}`;
    await audit(me.id, "event.unpublished", { event: eid });
    go(`/account/admin/events/${eid}`, { ok: "Event hidden from staff." });
  }
  await s`update portal_events set published_at = coalesce(published_at, now()) where id = ${eid}`;
  const sent = on(fd, "announce") ? await announceEvent(eid, await siteUrl()) : 0;
  await audit(me.id, "event.published", { event: eid, announced: sent });
  go(`/account/admin/events/${eid}`, { ok: sent ? `Published. The invite email went to ${sent} people on this event's crew.` : "Published." });
}

// ---------- Notices (each belongs to one event) ----------
export async function postNoticeAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  if (!UUID_RE.test(eid)) go("/account/admin/events", { error: "Open an event first." });
  const back = `/account/admin/events/${eid}/notices`;
  const title = str(fd, "title", 120);
  const body = str(fd, "body", 4000);
  if (!title || !body) go(back, { error: "Add a title and a message." });
  const s = await db();
  const [e] = await s<{ title: string; published: boolean }[]>`select title, published_at is not null as published from portal_events where id = ${eid}`;
  if (!e) go("/account/admin/events", { error: "That event is gone." });
  const [n] = await s<{ id: string }[]>`insert into portal_notices (title, body, pinned, event_id) values (${title}, ${body}, ${on(fd, "pinned")}, ${eid}) returning id`;
  let sent = 0;
  if (on(fd, "email") && e.published) {
    const people = await eventCrewEmails(eid);
    const base = await siteUrl();
    await sendMany(people.map((p) => ({ to: p.email, subject: `${e.title}: ${title}`, text: `Hi ${p.name || "there"},\n\n${body}\n\nSee the event: ${base}/account/events/${eid}` })));
    sent = people.length;
    await s`update portal_notices set emailed_at = now() where id = ${n.id}`;
  }
  await audit(me.id, "notice.posted", { notice: n.id, event: eid, emailed: sent });
  go(back, { ok: sent ? `Posted and emailed to ${sent} people on this event's crew.` : e.published ? "Posted." : "Saved. Crew see it once you publish the event." });
}

export async function archiveNoticeAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  const [n] = await s<{ event_id: string | null }[]>`update portal_notices set archived = true where id = ${id(fd, "notice")} returning event_id`;
  await audit(me.id, "notice.archived", { notice: id(fd, "notice") });
  go(n?.event_id ? `/account/admin/events/${n.event_id}/notices` : "/account/admin/events", { ok: "Notice moved to history." });
}
