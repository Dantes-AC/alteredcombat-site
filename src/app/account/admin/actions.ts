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
import { announceEvent, activeStaffEmails, confirmShift } from "@/lib/portal/notify";
import { azToDate, fmtRange } from "@/lib/portal/time";
import { ensureRoles } from "@/lib/portal/roles";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const id = (fd: FormData, k: string) => str(fd, k, 40);
const on = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
function go(path: string, msg: { error?: string; ok?: string }): never {
  redirect(`${path}?${flashQuery({ ...(msg as Record<string, string>), n: Date.now().toString(36) })}`);
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{1,2}:\d{2}$/;

// ---------- People ----------
export async function inviteAction(fd: FormData) {
  const me = await requireUser("owner");
  const email = str(fd, "email", 160).toLowerCase();
  const name = str(fd, "name", 80);
  const senior = on(fd, "senior");
  if (!EMAIL_RE.test(email)) go("/account/admin/people", { error: "Enter a valid email." });
  const s = await db();
  const [u] = await s<{ status: string }[]>`select status from portal_users where email = ${email}`;
  if (u && u.status === "active") go("/account/admin/people", { error: "That email already has an active account." });
  await s`update portal_tokens set used_at = now() where email = ${email} and kind = 'invite' and used_at is null`;
  const token = randomToken(32);
  await s`insert into portal_tokens (token_hash, kind, email, role, senior, created_by, expires_at)
          values (${sha256(token)}, 'invite', ${email}, 'staff', ${senior}, ${me.id}, now() + interval '7 days')`;
  const link = `${await siteUrl()}/account/invite?token=${token}`;
  await sendMail({ to: email, subject: "You're invited to the Altered Combat staff portal",
    text: `Hi${name ? " " + name : ""},\n\nYou've been invited to the Altered Combat staff portal, where you sign up for event shifts.\n\nSet up your account here:\n${link}\n\nThis link works once, for 7 days.` });
  await audit(me.id, "invite.sent", { email, senior });
  if (!mailConfigured()) {
    (await cookies()).set("ac_invite_link", link, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/account/admin/people", maxAge: 120 });
    go("/account/admin/people", { ok: `Invite made for ${email}. Email isn't set up yet, so copy the link below and send it yourself.` });
  }
  go("/account/admin/people", { ok: `Invite sent to ${email}.` });
}

export async function cancelInviteAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  await s`update portal_tokens set used_at = now() where token_hash = ${str(fd, "token", 80)} and kind = 'invite' and used_at is null`;
  await audit(me.id, "invite.cancelled");
  go("/account/admin/people", { ok: "Invite cancelled." });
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
  const [u] = await s<{ id: string; email: string; name: string }[]>`
    update portal_users set status = 'active', role = 'staff', senior = ${on(fd, "senior")}, updated_at = now()
    where id = ${id(fd, "user")} and status = 'pending' returning id, email, name`;
  if (!u) go("/account/admin/people", { error: "That account was already handled." });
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
  await audit(me.id, "event.created", { event: e.id });
  go(`/account/admin/events/${e.id}`, { ok: "Event saved as a draft. Add shifts, then publish." });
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
  go(`/account/admin/events/${eid}`, { ok: sent ? `Published. "New event added" email sent to ${sent} people.` : "Published." });
}

// ---------- Notices ----------
export async function postNoticeAction(fd: FormData) {
  const me = await requireUser("owner");
  const title = str(fd, "title", 120);
  const body = str(fd, "body", 4000);
  if (!title || !body) go("/account/admin/notices", { error: "Add a title and a message." });
  const s = await db();
  const [n] = await s<{ id: string }[]>`insert into portal_notices (title, body, pinned) values (${title}, ${body}, ${on(fd, "pinned")}) returning id`;
  let sent = 0;
  if (on(fd, "email")) {
    const people = await activeStaffEmails();
    const base = await siteUrl();
    await sendMany(people.map((p) => ({ to: p.email, subject: `Staff notice: ${title}`, text: `Hi ${p.name || "there"},\n\n${body}\n\nSee all notices: ${base}/account` })));
    sent = people.length;
    await s`update portal_notices set emailed_at = now() where id = ${n.id}`;
  }
  await audit(me.id, "notice.posted", { notice: n.id, emailed: sent });
  go("/account/admin/notices", { ok: sent ? `Posted and emailed to ${sent} people.` : "Posted." });
}

export async function archiveNoticeAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  await s`update portal_notices set archived = true where id = ${id(fd, "notice")}`;
  await audit(me.id, "notice.archived", { notice: id(fd, "notice") });
  go("/account/admin/notices", { ok: "Notice moved to history." });
}
