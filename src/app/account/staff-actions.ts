"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { RuleError, signUpForShift, signUpForEvent, dropShift, offerSwap, acceptSwap, cancelRequest } from "@/lib/portal/shifts";
import { audit } from "@/lib/portal/audit";
import { confirmShift } from "@/lib/portal/notify";
import { sendMail } from "@/lib/portal/mail";
import { siteUrl } from "@/lib/portal/request";
import { fmtRange } from "@/lib/portal/time";

function go(path: string, msg: { error?: string; ok?: string }): never {
  redirect(`${path}?${new URLSearchParams(msg as Record<string, string>).toString()}`);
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

export async function signUpShiftAction(fd: FormData) {
  const me = await requireUser("staff");
  const path = ret(fd);
  await run(path, async () => {
    const { signupId, shift } = await signUpForShift(me, id(fd, "shift"));
    await audit(me.id, "shift.signup", { shift: shift.id });
    const s = await db();
    const [e] = await s<{ title: string; location: string }[]>`select title, location from portal_events where id = ${shift.event_id}`;
    await confirmShift({ to: me.email, name: me.name, signupId, eventTitle: e.title, job: shift.job, location: e.location,
      start: new Date(shift.starts_at), end: new Date(shift.ends_at), base: await siteUrl() }).catch((err) => console.error(err));
    return `You're on ${shift.job}, ${fmtRange(shift.starts_at, shift.ends_at)}. A confirmation email is on its way.`;
  });
}

export async function signUpEventAction(fd: FormData) {
  const me = await requireUser("staff");
  const path = ret(fd);
  await run(path, async () => {
    const e = await signUpForEvent(me, id(fd, "event"));
    await audit(me.id, "event.signup", { event: e.id });
    await sendMail({ to: me.email, subject: `You're signed up for ${e.title}`, text: `Hi ${me.name},\n\nYou're signed up to work all of ${e.title}. Jerry will confirm your schedule.\n\nDashboard: ${await siteUrl()}/account` }).catch(console.error);
    return `You're signed up for the whole event. We'll confirm your schedule.`;
  });
}

export async function dropAction(fd: FormData) {
  const me = await requireUser("staff");
  const path = ret(fd);
  await run(path, async () => {
    const r = await dropShift(me, id(fd, "signup"), String(fd.get("note") ?? ""));
    await audit(me.id, r.done ? "shift.drop" : "shift.drop_requested", { signup: id(fd, "signup") });
    if (r.done) return "Shift dropped. The slot is open for someone else.";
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
  await s`insert into portal_notice_reads (notice_id, user_id) values (${id(fd, "notice")}, ${me.id}) on conflict do nothing`;
  redirect("/account");
}

async function notifyOwner(subject: string, text: string) {
  const s = await db();
  const owners = await s<{ email: string }[]>`select email from portal_users where role = 'owner' and status = 'active'`;
  for (const o of owners) await sendMail({ to: o.email, subject, text }).catch(console.error);
}
