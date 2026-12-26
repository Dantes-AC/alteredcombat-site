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
import { decideRequest, RuleError, signUpForShift, isSeniorGuard } from "@/lib/portal/shifts";
import { announceEvent, eventCrewEmails, confirmShift, audienceCounts } from "@/lib/portal/notify";
import { importEvent } from "@/lib/portal/event-file";
import { azToDate, fmtRange, fmtWhen, fmtDate, fmtTime, fmtDay } from "@/lib/portal/time";
import { ensureRoles } from "@/lib/portal/roles";
import { pickedTitleId, shiftsTitleCantTake, isBuiltIn, crewTitles } from "@/lib/portal/crew-titles";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
// Ids are checked for shape; anything else becomes an id that matches nothing.
const id = (fd: FormData, k: string) => { const v = str(fd, k, 40); return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v) ? v : "00000000-0000-0000-0000-000000000000"; };
const on = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
function go(path: string, msg: { error?: string; ok?: string }): never {
  redirect(`${path}?${flashQuery({ ...(msg as Record<string, string>), n: Date.now().toString(36) })}`);
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Runs a change; if the database refuses it because someone would be left on a shift their title can't take, says so. */
async function seniorSafe<T>(back: string, msg: string, run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (e) { if (isSeniorGuard(e)) go(back, { error: `${msg} Nothing was saved.` }); throw e; }
}
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{1,2}:\d{2}$/;

// ---------- People ----------
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const peoplePage = (eid: string) => `/account/admin/events/${eid}/people`;

/** Adds someone new to the crew list. They get an email to set up their account, then see every published event. */
export async function addCrewMemberAction(fd: FormData) {
  const me = await requireUser("owner");
  const back = "/account/admin/people";
  const email = str(fd, "email", 160).toLowerCase();
  const name = str(fd, "name", 80).replace(/[\r\n\t]+/g, " ");
  if (!name) go(back, { error: "Enter their name." });
  if (!EMAIL_RE.test(email)) go(back, { error: "Enter a valid email." });
  const s = await db();
  const titleId = await pickedTitleId(str(fd, "title", 40));
  const [u] = await s<{ id: string; status: string; role: string }[]>`select id, status, role from portal_users where email = ${email}`;
  if (u && u.status === "active") go(back, { error: "That person already has an account. They're on the crew list below." });
  if (u && u.status === "inactive") go(back, { error: "That person has an account that's turned off. Set it back to Active on the crew list below." });
  await s`update portal_tokens set used_at = now() where email = ${email} and kind = 'invite' and used_at is null`;
  const token = randomToken(32);
  await s`insert into portal_tokens (token_hash, kind, email, role, title_id, created_by, expires_at)
          values (${sha256(token)}, 'invite', ${email}, 'staff', ${titleId}, ${me.id}, now() + interval '7 days')`;
  const link = `${await siteUrl()}/account/invite?token=${token}`;
  await sendMail({ to: email, subject: "Set up your Altered Combat staff account",
    text: `Hi ${name},\n\nYou've been added to the Altered Combat crew. Set up your staff portal account to see upcoming events and sign up for shifts:\n${link}\n\nThis link works once, for 7 days.` });
  await audit(me.id, "invite.sent", { email, title: titleId });
  if (!mailConfigured()) {
    (await cookies()).set("ac_invite_link", link, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: back, maxAge: 120 });
    go(back, { ok: `${name} is added. Email isn't set up yet, so copy the link below and send it yourself.` });
  }
  go(back, { ok: `${name} is added. The account setup email went to ${email}.` });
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
  const titleId = await pickedTitleId(str(fd, "title", 40));
  const [u] = await s<{ id: string; email: string; name: string; signup_event_id: string | null }[]>`
    update portal_users set status = 'active', role = 'staff', title_id = ${titleId}, updated_at = now()
    where id = ${id(fd, "user")} and status = 'pending' returning id, email, name, signup_event_id`;
  if (!u) go("/account/admin/people", { error: "That account was already handled." });
  await cancelInvitesFor(u.id);
  await audit(me.id, "user.approved", { user: u.id, title: titleId });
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
  const titleId = await pickedTitleId(str(fd, "title", 40));
  // Before a title change, say which of their upcoming shifts the new title can't take. Nothing is dropped quietly.
  const [cur] = await s<{ title_id: string | null }[]>`select title_id from portal_users where id = ${uid}`;
  const held = cur && cur.title_id !== titleId ? await shiftsTitleCantTake([uid], titleId) : [];
  if (held.length) go("/account/admin/people", { error: `${held[0].name} is on ${held.length > 5 ? "6 or more" : held.length} shift${held.length > 1 ? "s" : ""} that title can't take: ${held.slice(0, 3).map((h) => `${h.title}, ${h.event}, ${fmtDate(h.starts_at)} ${fmtTime(h.starts_at)}`).join("; ")}. Take them off ${held.length > 1 ? "those shifts" : "that shift"} first, or tick that box in the title table. Nothing was saved.` });
  await seniorSafe("/account/admin/people", "They're on a shift that title can't take. Take them off it first.", () => s`update portal_users set title_id = ${titleId}, status = ${status}, updated_at = now()
          where id = ${uid} and role <> 'owner' and status in ('active','inactive')`);
  if (status === "inactive") await s`delete from portal_sessions where user_id = ${uid}`;
  await cancelInvitesFor(uid);
  await audit(me.id, "user.updated", { user: uid, title: titleId, status });
  go("/account/admin/people", { ok: "Saved." });
}

// ---------- Crew titles (one list for the whole crew) ----------
const titlesBack = "/account/admin/people";

export async function addCrewTitleAction(fd: FormData) {
  const me = await requireUser("owner");
  const name = str(fd, "name", 60).replace(/[\r\n\t]+/g, " ");
  if (!name) go(titlesBack, { error: "A title needs a name." });
  const s = await db();
  const [dupe] = await s`select 1 from portal_crew_titles where lower(name) = lower(${name})`;
  if (dupe) go(titlesBack, { error: `There's already a title called ${name}.` });
  // A new title starts able to take only its own shifts. Tick more in the table.
  await s`insert into portal_crew_titles (name) values (${name})`;
  await audit(me.id, "crew_title.added", { name });
  go(titlesBack, { ok: `${name} added. It can take only ${name} shifts until you tick more in the table.` });
}

/** The title table: one box per (title someone has, shift title). Saves every box at once. */
export async function saveTitleTableAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  const titles = await crewTitles();
  // Only the titles the page showed change, so a title added since then keeps its boxes.
  const shown = new Set(String(fd.get("shown") ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)));
  const ids = new Set(titles.map((t) => t.id).filter((x) => shown.has(x)));
  const want = new Set<string>();
  for (const [k, v] of fd.entries()) {
    const m = /^r:([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(k);
    if (m && v === "on" && ids.has(m[1]) && ids.has(m[2])) want.add(`${m[1]}:${m[2]}`);
  }
  const res = await seniorSafe(titlesBack, "Someone is on a shift their title would no longer be able to take. Take them off it first.", () => s.begin(async (tx) => {
    // Lock the table so two saves can't cross.
    await tx`lock table portal_title_rights in share row exclusive mode`;
    const have = await tx<{ holder: string; takes: string }[]>`select holder, takes from portal_title_rights`;
    const haveSet = new Set(have.map((r) => `${r.holder}:${r.takes}`));
    const off = have.filter((r) => ids.has(r.holder) && ids.has(r.takes) && !want.has(`${r.holder}:${r.takes}`));
    const on = [...want].filter((k) => !haveSet.has(k)).map((k) => k.split(":"));
    const name = (i: string) => titles.find((t) => t.id === i)?.name ?? "";
    // Say who would be left on a shift their title can no longer take, before anything is saved.
    for (const r of off) {
      const [x] = await tx<{ name: string; event: string; starts_at: Date }[]>`
        select u.name, e.title as event, sh.starts_at from portal_signups su join portal_users u on u.id = su.user_id
        join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id
        where u.title_id = ${r.holder} and su.status = 'active' and sh.ends_at > now()
          and lower(portal_shift_title(sh.id)) = lower(${name(r.takes)}) order by sh.starts_at limit 1`;
      if (x) throw new RuleError(`${x.name} (${name(r.holder)}) is on a ${name(r.takes)} shift: ${x.event}, ${fmtDate(x.starts_at)} ${fmtTime(x.starts_at)}. Take them off it first, or leave that box ticked. Nothing was saved.`);
    }
    for (const r of off) await tx`delete from portal_title_rights where holder = ${r.holder} and takes = ${r.takes}`;
    for (const [h, t] of on) await tx`insert into portal_title_rights (holder, takes) values (${h}, ${t}) on conflict do nothing`;
    return { off: off.length, on: on.length };
  }).catch((e) => { if (e instanceof RuleError) return { error: e.message }; throw e; }));
  if ("error" in res) go(titlesBack, { error: res.error });
  await audit(me.id, "crew_title.table", { added: res.on, removed: res.off });
  go(titlesBack, { ok: res.on || res.off ? "Title table saved." : "No change." });
}

export async function deleteCrewTitleAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  const [t] = await s<{ id: string; name: string }[]>`select id, name from portal_crew_titles where id = ${id(fd, "title")}`;
  if (!t) go(titlesBack, { error: "That title is gone. Reload the page." });
  if (isBuiltIn(t.name)) go(titlesBack, { error: `${t.name} can't be removed.` });
  const [{ people }] = await s<{ people: number }[]>`select count(*)::int as people from portal_users where title_id = ${t.id}`;
  const [{ events }] = await s<{ events: number }[]>`select count(distinct event_id)::int as events from (
    select event_id from portal_event_titles where lower(name) = lower(${t.name}) union all select event_id from portal_shifts where lower(title) = lower(${t.name})) x`;
  if (people || events) go(titlesBack, { error: `${t.name} is still used by ${people ? `${people} ${people > 1 ? "people" : "person"}` : ""}${people && events ? " and " : ""}${events ? `${events} event${events > 1 ? "s" : ""}` : ""}. Change those first.` });
  await s`delete from portal_crew_titles where id = ${t.id}`;
  await audit(me.id, "crew_title.deleted", { title: t.id });
  go(titlesBack, { ok: `${t.name} removed.` });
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

/** One shift per line: date, start, end, job, slots, senior (optional, for a Senior Event Host shift). Example: 2027-01-15, 09:00, 15:00, Arena marshal, 2, senior */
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
  const announce = on(fd, "announce");
  await s`update portal_events set published_at = coalesce(published_at, now()), announce = ${announce} where id = ${eid}`;
  const sent = announce ? await announceEvent(eid, await siteUrl()) : 0;
  const c = await audienceCounts(eid);
  await audit(me.id, "event.published", { event: eid, announced: sent });
  const later = c.opens && c.later ? ` The other ${c.later} see it ${fmtWhen(c.opens)}${announce ? " and get their email then" : ""}.` : "";
  go(`/account/admin/events/${eid}`, { ok: `Published.${sent ? ` The email went to ${sent} ${sent === 1 ? "person" : "people"}.` : ""}${later}` });
}

// ---------- Head start: picked people see an event first, then everyone on a day you choose ----------
export async function saveHeadStartAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  const back = peoplePage(eid);
  const s = await db();
  const [e] = await s<{ starts_on: string; published: boolean; opens_to_all_at: Date | null; announce: boolean }[]>`
    select starts_on::text, published_at is not null as published, opens_to_all_at, announce from portal_events where id = ${eid}`;
  if (!e) go("/account/admin/events", { error: "That event is gone." });
  if (e.published && (!e.opens_to_all_at || new Date(e.opens_to_all_at) <= new Date())) go(back, { error: "This event is already open to everyone, so a head start can't be added now." });
  const day = str(fd, "day", 10);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const real = DAY_RE.test(day) && !Number.isNaN(Date.parse(day + "T12:00:00Z")) && new Date(day + "T12:00:00Z").toISOString().slice(0, 10) === day;
  if (!real) go(back, { error: "Pick the day it opens to everyone." });
  if (day > e.starts_on) go(back, { error: `Pick a day on or before the event starts (${fmtDay(e.starts_on)}).` });
  if (day < today) go(back, { error: "Pick today or a later day." });
  if (azToDate(day, "07:00") <= new Date()) go(back, { error: "It opens at 7:00 AM Arizona time, and that's already passed today. Pick a later day, or open it to everyone now." });
  const ids = [...new Set(fd.getAll("user").map((v) => String(v).slice(0, 40)))].filter((x) => UUID_RE.test(x)).slice(0, 1000);
  if (!ids.length) go(back, { error: "Tick at least one person for the head start." });
  const opens = azToDate(day, "07:00");
  await s.begin(async (tx) => {
    await tx`update portal_events set opens_to_all_at = ${opens}, opened_announced_at = null where id = ${eid}`;
    await tx`update portal_event_invites set head_start = false where event_id = ${eid}`;
    await tx`insert into portal_event_invites (event_id, user_id, invited_by, head_start)
      select ${eid}, u.id, ${me.id}, true from portal_users u where u.id::text in ${tx(ids)} and u.status = 'active' and u.role = 'staff'
      on conflict (event_id, user_id) do update set head_start = true`;
  });
  // On a published event, anyone newly picked gets the email now (if publishing sent emails).
  const sent = e.published && e.announce ? await announceEvent(eid, await siteUrl()) : 0;
  await audit(me.id, "event.head_start_saved", { event: eid, people: ids.length, day, emailed: sent });
  go(back, { ok: `Head start saved. It opens to everyone ${fmtWhen(opens)}.${sent ? ` ${sent} newly picked ${sent === 1 ? "person was" : "people were"} emailed.` : ""}` });
}

/** On a draft, turns the head start off. On a published event, opens it to everyone now. */
export async function endHeadStartAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = id(fd, "event");
  const back = peoplePage(eid);
  const s = await db();
  const [e] = await s<{ published: boolean; announce: boolean }[]>`select published_at is not null as published, announce from portal_events where id = ${eid}`;
  if (!e) go("/account/admin/events", { error: "That event is gone." });
  if (!e.published) {
    await s`update portal_events set opens_to_all_at = null where id = ${eid}`;
    await s`update portal_event_invites set head_start = false where event_id = ${eid}`;
    await audit(me.id, "event.head_start_off", { event: eid });
    go(back, { ok: "Head start is off. Everyone sees the event when you publish it." });
  }
  await s`update portal_events set opens_to_all_at = least(opens_to_all_at, now()), opened_announced_at = now() where id = ${eid}`;
  const sent = e.announce ? await announceEvent(eid, await siteUrl()) : 0;
  await audit(me.id, "event.opened_early", { event: eid, emailed: sent });
  go(back, { ok: `Open to everyone now.${sent ? ` The email went to ${sent} more ${sent === 1 ? "person" : "people"}.` : ""}` });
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
  go(back, { ok: sent ? `Posted and emailed to ${sent} ${sent === 1 ? "person" : "people"} who can see this event.` : e.published ? "Posted." : "Saved. Crew see it once you publish the event." });
}

export async function archiveNoticeAction(fd: FormData) {
  const me = await requireUser("owner");
  const s = await db();
  const [n] = await s<{ event_id: string | null }[]>`update portal_notices set archived = true where id = ${id(fd, "notice")} returning event_id`;
  await audit(me.id, "notice.archived", { notice: id(fd, "notice") });
  go(n?.event_id ? `/account/admin/events/${n.event_id}/notices` : "/account/admin/events", { ok: "Notice moved to history." });
}
