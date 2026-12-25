"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { RuleError, signUpForShift, signUpForEvent, dropShift, offerSwap, acceptSwap, cancelRequest } from "@/lib/portal/shifts";
import { audit } from "@/lib/portal/audit";
import { hit } from "@/lib/portal/rate";
import { flashQuery } from "@/lib/portal/flash";
import { confirmShifts } from "@/lib/portal/notify";
import { sendMail } from "@/lib/portal/mail";
import { siteUrl } from "@/lib/portal/request";
import { fmtRange } from "@/lib/portal/time";
import { eventQuestions, readAnswers, saveAnswers, myAnswers } from "@/lib/portal/questions";

/** An event's questions, answered on its sign-up form. Saves the answers, or sends the person back if one is missing. */
async function answerEventQuestions(fd: FormData, userId: string, eventIds: string[], path: string) {
  const current = await myAnswers(userId);
  for (const eid of [...new Set(eventIds)]) {
    // Questions already answered aren't on the form, so only the rest are checked.
    const qa = readAnswers(fd, (await eventQuestions(eid)).filter((q) => !current[q.id]), { current });
    if ("error" in qa) go(path, { error: `${qa.error} It's needed before you sign up.` });
    await saveAnswers(userId, qa.answers!);
  }
}

function go(path: string, msg: { error?: string; ok?: string }): never {
  redirect(`${path}?${flashQuery(msg as Record<string, string>)}`);
}
const id = (fd: FormData, k: string) => String(fd.get(k) ?? "").slice(0, 40);
const ret = (fd: FormData) => {
  const r = String(fd.get("return") ?? "/account");
  return r.startsWith("/account") && !r.startsWith("//") ? r.split("?")[0] : "/account";
};

async function run(path: string, fn: () => Promise<string>): Promise<never> {
  let ok: string;
  try {
    ok = await fn();
  } catch (e) {
    if (e instanceof RuleError) go(path, { error: e.message });
    throw e;
  }
  go(path, { ok });
}


/** Signs up for every ticked shift at once, then sends one email listing them all. */
export async function signUpShiftsAction(fd: FormData) {
  const me = await requireUser("staff");
  const path = ret(fd);
  const ids = [...new Set(fd.getAll("shift").map((v) => String(v).slice(0, 40)))].slice(0, 40);
  if (!ids.length) go(path, { error: "Tick at least one shift first." });
  const s = await db();
  const done: { signupId: string; job: string; start: Date; end: Date; eventId: string }[] = [];
  const failed: string[] = [];
  // Only shifts of published events this person is invited to (the owner: any published event).
  const order = await s<{ id: string; event_id: string }[]>`select sh.id, sh.event_id from portal_shifts sh join portal_events e on e.id = sh.event_id
    where sh.id::text in ${s(ids)} and e.published_at is not null
      and portal_sees_event(e.id, ${me.id})
    order by sh.starts_at`;
  if (!order.length) go(path, { error: "Those shifts aren't open." });
  await answerEventQuestions(fd, me.id, order.map((o) => o.event_id), path);
  for (const { id: sid } of order) {
    try {
      const { signupId, shift } = await signUpForShift(me, sid);
      done.push({ signupId, job: shift.job, start: new Date(shift.starts_at), end: new Date(shift.ends_at), eventId: shift.event_id });
      await audit(me.id, "shift.signup", { shift: shift.id });
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      const [sh] = await s<{ job: string; starts_at: Date; ends_at: Date }[]>`select portal_job_label(id) as job, starts_at, ends_at from portal_shifts where id = ${sid}`;
      failed.push(`${sh ? `${sh.job}, ${fmtRange(sh.starts_at, sh.ends_at)}` : "One shift"}: ${e.message}`);
    }
  }
  if (done.length) {
    const [e] = await s<{ title: string; location: string }[]>`select title, location from portal_events where id = ${done[0].eventId}`;
    const base = await siteUrl();
    await confirmShifts({ to: me.email, name: me.name, eventTitle: e.title, location: e.location, base, shifts: done }).catch((err) => console.error(err));
    await notifyOwner(`Sign-up: ${e.title}`, `${me.name} signed up for:\n${done.map((d) => `- ${d.job}, ${fmtRange(d.start, d.end)}`).join("\n")}\n(Arizona time)\n\n${base}/account/admin/events/${done[0].eventId}`);
  }
  const okText = done.length ? `You're on ${done.length} shift${done.length === 1 ? "" : "s"}. One confirmation email lists ${done.length === 1 ? "it" : "them all"}.` : "";
  if (failed.length) go(path, { ...(okText ? { ok: okText } : {}), error: `${done.length ? "These didn't go through. " : ""}${failed.join(" ")}` });
  go(path, { ok: okText });
}

export async function signUpEventAction(fd: FormData) {
  const me = await requireUser("staff");
  const path = ret(fd);
  const s = await db();
  const [ev] = await s<{ id: string }[]>`select id from portal_events where id::text = ${id(fd, "event")} and published_at is not null and portal_sees_event(id, ${me.id})`;
  if (!ev) go(path, { error: "That event isn't open." });
  await answerEventQuestions(fd, me.id, [ev.id], path);
  await run(path, async () => {
    const e = await signUpForEvent(me, ev.id);
    await audit(me.id, "event.signup", { event: e.id });
    await notifyOwner(`Sign-up: ${e.title}`, `${me.name} signed up to work the whole event.\n\n${await siteUrl()}/account/admin/events/${e.id}`);
    await sendMail({ to: me.email, subject: `You're signed up for ${e.title}`, text: `Hi ${me.name},\n\nYou're signed up to work all of ${e.title}. We'll confirm your schedule.\n\nDashboard: ${await siteUrl()}/account` }).catch(console.error);
    return `You're signed up for the whole event. We'll confirm your schedule.`;
  });
}

export async function dropAction(fd: FormData) {
  const me = await requireUser("staff");
  const path = ret(fd);
  await run(path, async () => {
    const s = await db();
    const [was] = await s<{ title: string; job: string; starts_at: Date; ends_at: Date; event_id: string }[]>`
      select e.title, portal_job_label(sh.id) as job, sh.starts_at, sh.ends_at, e.id as event_id from portal_signups su
      join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id where su.id = ${id(fd, "signup")} and su.user_id = ${me.id}`;
    const r = await dropShift(me, id(fd, "signup"), String(fd.get("note") ?? ""));
    await audit(me.id, r.done ? "shift.drop" : "shift.drop_requested", { signup: id(fd, "signup") });
    if (r.done) {
      if (was) await notifyOwner(`Dropped: ${was.title}`, `${me.name} dropped ${was.job}, ${fmtRange(was.starts_at, was.ends_at)} (Arizona time). The spot is open again.\n\n${await siteUrl()}/account/admin/events/${was.event_id}`);
      return "Shift dropped. The slot is open for someone else.";
    }
    await notifyOwner("Drop request waiting", `${me.name} asked to drop a shift. Approve or decline: ${await siteUrl()}/account/admin`);
    return `Request sent. ${r.reason} You're still on the shift until then.`;
  });
}

export async function offerSwapAction(fd: FormData) {
  const me = await requireUser("staff");
  const path = ret(fd);
  await run(path, async () => {
    await offerSwap(me, id(fd, "signup"), String(fd.get("note") ?? ""));
    await audit(me.id, "swap.offered", { signup: id(fd, "signup") });
    return "Your shift is offered to the crew. When someone takes it, the swap still needs approval. You're still on it until then.";
  });
}

export async function acceptSwapAction(fd: FormData) {
  const me = await requireUser("staff");
  const path = ret(fd);
  const s = await db();
  const [ev] = await s<{ event_id: string }[]>`select sh.event_id from portal_requests r join portal_signups su on su.id = r.signup_id join portal_shifts sh on sh.id = su.shift_id where r.id::text = ${id(fd, "request")}`;
  if (ev) await answerEventQuestions(fd, me.id, [ev.event_id], path);
  await run(path, async () => {
    await acceptSwap(me, id(fd, "request"));
    await audit(me.id, "swap.accepted", { request: id(fd, "request") });
    await notifyOwner("Swap waiting for your OK", `${me.name} offered to take a shift. Approve or decline: ${await siteUrl()}/account/admin`);
    return "Thanks. The swap still needs approval, and you'll get an email when it's final.";
  });
}

export async function cancelRequestAction(fd: FormData) {
  const me = await requireUser("staff");
  await cancelRequest(me, id(fd, "request"));
  await audit(me.id, "request.cancelled", { request: id(fd, "request") });
  go(ret(fd), { ok: "Request cancelled. You're still on the shift." });
}

export async function readNoticeAction(fd: FormData) {
  const me = await requireUser("staff");
  const s = await db();
  const nid = id(fd, "notice");
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(nid)) {
    await s`insert into portal_notice_reads (notice_id, user_id)
      select n.id, ${me.id} from portal_notices n where n.id = ${nid} and not n.archived
        and exists (select 1 from portal_events e where e.id = n.event_id and e.published_at is not null) and portal_sees_event(n.event_id, ${me.id})
      on conflict do nothing`;
  }
  redirect("/account");
}

async function notifyOwner(subject: string, text: string) {
  const s = await db();
  // Owners get these alerts, except about their own sign-ups and drops, and at most 10 an hour per person.
  const me = await requireUser("staff");
  if (!(await hit(`owner-alert:${me.id}`, 10, 3600))) return;
  const owners = await s<{ email: string }[]>`select email from portal_users where role = 'owner' and status = 'active' and id <> ${me.id}`;
  for (const o of owners) await sendMail({ to: o.email, subject, text }).catch(console.error);
}
