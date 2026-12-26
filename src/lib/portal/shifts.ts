import type { PayBits } from "@/lib/portal/pay";
import "server-only";
import type { TransactionSql } from "postgres";
import { db } from "./db";
import { hoursBetween } from "./time";
import type { User } from "./auth";
import { canSee } from "./invites";

export type EventRow = {
  id: string;
  title: string;
  location: string;
  starts_on: string;
  ends_on: string;
  details: string;
  signup_mode: "shift" | "event" | "both";
  max_crew: number | null;
  min_hours: string;
  drop_cutoff_hours: number;
  published_at: Date | null;
  announced_at: Date | null;
  signups_close_on: string | null;
};

export type ShiftRow = Partial<PayBits> & {
  id: string;
  event_id: string;
  starts_at: Date;
  ends_at: Date;
  job: string;
  slots: number;
  senior_only: boolean;
  taken: number;
  mine: boolean;
  /** Whether this person's title can take it. */
  can_take?: boolean;
  title_name?: string;
};

export class RuleError extends Error {}
/** The database refused a change that would leave someone on a shift their title can't take. */
export const isSeniorGuard = (e: unknown) => e instanceof Error && e.message.includes("AC_SENIOR");
const seniorMsg = (e: unknown, msg: string) => { if (isSeniorGuard(e)) throw new RuleError(msg); throw e; };

export type Tx = TransactionSql<Record<string, unknown>>;

async function crewCount(tx: Tx, eventId: string): Promise<number> {
  const [r] = await tx<{ n: number }[]>`
    select count(*)::int as n from (
      select su.user_id from portal_signups su join portal_shifts sh on sh.id = su.shift_id
       where sh.event_id = ${eventId} and su.status = 'active'
      union
      select user_id from portal_event_crew where event_id = ${eventId}
    ) c`;
  return r.n;
}

async function isCrew(tx: Tx, eventId: string, userId: string): Promise<boolean> {
  const [r] = await tx<{ n: number }[]>`
    select (
      (select count(*) from portal_signups su join portal_shifts sh on sh.id = su.shift_id
        where sh.event_id = ${eventId} and su.user_id = ${userId} and su.status = 'active')
      + (select count(*) from portal_event_crew where event_id = ${eventId} and user_id = ${userId})
    )::int as n`;
  return r.n > 0;
}

export async function hoursFor(tx: Tx, eventId: string, userId: string): Promise<number> {
  const [r] = await tx<{ h: string | null }[]>`
    select sum(extract(epoch from (sh.ends_at - sh.starts_at)) / 3600) as h
    from portal_signups su join portal_shifts sh on sh.id = su.shift_id
    where sh.event_id = ${eventId} and su.user_id = ${userId} and su.status = 'active'`;
  return Number(r.h || 0);
}

function assertCanWork(user: User) {
  if (user.status !== "active" || (user.role !== "staff" && user.role !== "owner")) {
    throw new RuleError("Your account can't sign up for shifts yet.");
  }
}

/** Checks every rule for putting this user on this shift, inside the caller's transaction. */
async function checkShiftRules(tx: Tx, user: User, shiftId: string, opts: { ignoreSignupId?: string; byOwner?: boolean } = {}) {
  const [shift] = await tx<(ShiftRow & EventRow & { event_id: string })[]>`
    select sh.*, portal_job_label(sh.id) as job, e.title, e.signup_mode, e.max_crew, e.published_at, e.ends_on, e.signups_close_on::text as signups_close_on,
      (now() at time zone 'America/Phoenix')::date > e.signups_close_on as closed
    from portal_shifts sh join portal_events e on e.id = sh.event_id
    where sh.id = ${shiftId} for update of sh`;
  if (!shift || (!shift.published_at && !opts.byOwner)) throw new RuleError("That shift isn't open.");
  // Crew only reach events they're invited to. The owner putting someone on a shift invites them.
  // Crew only reach events they can see. The owner can put anyone on a shift.
  if (!opts.byOwner && !(await canSee(shift.event_id, user.id, tx))) throw new RuleError("That shift isn't open.");
  if ((shift as unknown as { closed: boolean }).closed && !opts.byOwner) throw new RuleError("Sign-ups for this event are closed. Contact Altered Combat.");
  if (shift.signup_mode === "event") throw new RuleError("This event takes whole-event sign-ups only.");
  if (new Date(shift.starts_at) < new Date()) throw new RuleError("That shift has already started.");
  // Whether their title can take it, read fresh so a title or table change counts at once.
  await tx`select 1 from portal_users where id = ${user.id} for share`;
  const [t] = await tx<{ ok: boolean; title: string }[]>`select portal_can_take(${user.id}, ${shiftId}) as ok, portal_shift_title(${shiftId}) as title`;
  if (!t.ok) throw new RuleError(opts.byOwner ? `Their title can't take ${t.title} shifts. Change that in the crew list.` : `That shift is for ${t.title} crew, and your title can't take it.`);

  const [{ taken }] = await tx<{ taken: number }[]>`
    select count(*)::int as taken from portal_signups where shift_id = ${shiftId} and status = 'active'`;
  if (taken >= shift.slots) throw new RuleError("That shift just filled up.");

  const [mine] = await tx`select 1 from portal_signups where shift_id = ${shiftId} and user_id = ${user.id} and status = 'active'`;
  if (mine) throw new RuleError("You're already on that shift.");

  const ignore = opts.ignoreSignupId ?? "00000000-0000-0000-0000-000000000000";
  const overlap = await tx`
    select 1 from portal_signups su join portal_shifts sh on sh.id = su.shift_id
    where su.user_id = ${user.id} and su.status = 'active' and su.id <> ${ignore}
      and sh.starts_at < ${shift.ends_at} and sh.ends_at > ${shift.starts_at} limit 1`;
  if (overlap.length) throw new RuleError("That shift overlaps one you already have.");

  // Lock the event row so two new people can't pass the crew cap at the same moment.
  await tx`select id from portal_events where id = ${shift.event_id} for update`;
  if (shift.max_crew && !(await isCrew(tx, shift.event_id, user.id))) {
    if ((await crewCount(tx, shift.event_id)) >= shift.max_crew) {
      throw new RuleError(`The crew for this event is full (${shift.max_crew} people).`);
    }
  }
  return shift;
}

export async function signUpForShift(user: User, shiftId: string, byOwner = false) {
  assertCanWork(user);
  const s = await db();
  return s.begin(async (tx) => {
    const shift = await checkShiftRules(tx, user, shiftId, { byOwner });
    const [row] = await tx<{ id: string }[]>`
      insert into portal_signups (shift_id, user_id) values (${shiftId}, ${user.id}) returning id`;
    return { signupId: row.id, shift };
  }).catch((e) => seniorMsg(e, byOwner ? "Their title can't take that shift. Change that in the crew list." : "Your title can't take that shift."));
}

export async function signUpForEvent(user: User, eventId: string) {
  assertCanWork(user);
  const s = await db();
  return s.begin(async (tx) => {
    const [e] = await tx<EventRow[]>`select * from portal_events where id = ${eventId} for update`;
    if (!e || !e.published_at) throw new RuleError("That event isn't open.");
    if (!(await canSee(eventId, user.id, tx))) throw new RuleError("That event isn't open.");
    const [{ closed }] = await tx<{ closed: boolean }[]>`select (now() at time zone 'America/Phoenix')::date > ${e.signups_close_on} as closed`;
    if (e.signups_close_on && closed) throw new RuleError("Sign-ups for this event are closed. Contact Altered Combat.");
    if (e.signup_mode === "shift") throw new RuleError("This event takes sign-ups by shift.");
    if (await isCrew(tx, eventId, user.id)) {
      const [already] = await tx`select 1 from portal_event_crew where event_id = ${eventId} and user_id = ${user.id}`;
      if (already) throw new RuleError("You're already signed up for this event.");
    } else if (e.max_crew && (await crewCount(tx, eventId)) >= e.max_crew) {
      throw new RuleError(`The crew for this event is full (${e.max_crew} people).`);
    }
    await tx`insert into portal_event_crew (event_id, user_id) values (${eventId}, ${user.id})`;
    return e;
  });
}

export type DropResult = { done: true } | { done: false; reason: string };

/** Drops right away when allowed, otherwise files a drop request for the owner. */
export async function dropShift(user: User, signupId: string, note: string): Promise<DropResult> {
  const s = await db();
  return s.begin(async (tx) => {
    const [row] = await tx<{ id: string; event_id: string; starts_at: Date; ends_at: Date; drop_cutoff_hours: number; min_hours: string }[]>`
      select su.id, sh.event_id, sh.starts_at, sh.ends_at, e.drop_cutoff_hours, e.min_hours
      from portal_signups su join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id
      where su.id = ${signupId} and su.user_id = ${user.id} and su.status = 'active' for update of su`;
    if (!row) throw new RuleError("That shift isn't on your list.");
    const open = await tx`select 1 from portal_requests where signup_id = ${signupId} and status in ('open','accepted')`;
    if (open.length) throw new RuleError("There's already a request open for this shift.");

    const hoursLeft = (await hoursFor(tx, row.event_id, user.id)) - hoursBetween(row.starts_at, row.ends_at);
    const min = Number(row.min_hours);
    const lateDrop = new Date(row.starts_at).getTime() - Date.now() < row.drop_cutoff_hours * 3600_000;
    const underMin = min > 0 && hoursLeft > 0.001 && hoursLeft + 0.001 < min;

    if (!lateDrop && !underMin) {
      await tx`update portal_signups set status = 'dropped', dropped_at = now() where id = ${signupId}`;
      return { done: true } as const;
    }
    await tx`insert into portal_requests (kind, signup_id, from_user, note) values ('drop', ${signupId}, ${user.id}, ${note.slice(0, 500)})`;
    return {
      done: false,
      reason: lateDrop
        ? `It's less than ${row.drop_cutoff_hours} hours before the shift, so this drop needs approval.`
        : `This would leave you under the ${min}-hour minimum, so this drop needs approval.`,
    } as const;
  });
}

/** A swap offer: another staff member takes the shift, then the owner approves it. */
export async function offerSwap(user: User, signupId: string, note: string) {
  const s = await db();
  await s.begin(async (tx) => {
    const [row] = await tx`select su.id from portal_signups su where su.id = ${signupId} and su.user_id = ${user.id} and su.status = 'active' for update`;
    if (!row) throw new RuleError("That shift isn't on your list.");
    const open = await tx`select 1 from portal_requests where signup_id = ${signupId} and status in ('open','accepted')`;
    if (open.length) throw new RuleError("There's already a request open for this shift.");
    await tx`insert into portal_requests (kind, signup_id, from_user, note) values ('swap', ${signupId}, ${user.id}, ${note.slice(0, 500)})`;
  });
}

export async function acceptSwap(user: User, requestId: string) {
  assertCanWork(user);
  const s = await db();
  return s.begin(async (tx) => {
    const [r] = await tx<{ id: string; signup_id: string; from_user: string; shift_id: string }[]>`
      select r.id, r.signup_id, r.from_user, su.shift_id from portal_requests r join portal_signups su on su.id = r.signup_id
      where r.id = ${requestId} and r.kind = 'swap' and r.status = 'open' and su.status = 'active' for update of r`;
    if (!r) throw new RuleError("That swap is no longer open.");
    if (r.from_user === user.id) throw new RuleError("You can't take your own shift.");
    // Check the taker against every rule, as if the giver's slot were free.
    const [sh] = await tx<{ senior_only: boolean; starts_at: Date; ends_at: Date; event_id: string }[]>`select * from portal_shifts where id = ${r.shift_id}`;
    if (!(await canSee(sh.event_id, user.id, tx))) throw new RuleError("That swap is no longer open.");
    await tx`select 1 from portal_users where id = ${user.id} for share`;
    const [t] = await tx<{ ok: boolean; title: string }[]>`select portal_can_take(${user.id}, ${r.shift_id}) as ok, portal_shift_title(${r.shift_id}) as title`;
    if (!t.ok) throw new RuleError(`That shift is for ${t.title} crew, and your title can't take it.`);
    const overlap = await tx`
      select 1 from portal_signups su join portal_shifts x on x.id = su.shift_id
      where su.user_id = ${user.id} and su.status = 'active' and x.starts_at < ${sh.ends_at} and x.ends_at > ${sh.starts_at} limit 1`;
    if (overlap.length) throw new RuleError("That shift overlaps one you already have.");
    if (new Date(sh.starts_at) <= new Date()) throw new RuleError("That shift has already started.");
    const [e] = await tx<{ max_crew: number | null; published: boolean; closed: boolean }[]>`
      select max_crew, published_at is not null as published,
        coalesce((now() at time zone 'America/Phoenix')::date > signups_close_on, false) as closed
      from portal_events where id = ${sh.event_id} for update`;
    if (!e.published) throw new RuleError("That swap is no longer open.");
    if (e.closed) throw new RuleError("Sign-ups for this event are closed. Contact Altered Combat.");
    if (e.max_crew && !(await isCrew(tx, sh.event_id, user.id)) && (await crewCount(tx, sh.event_id)) >= e.max_crew) {
      throw new RuleError(`The crew for this event is full (${e.max_crew} people).`);
    }
    await tx`update portal_requests set status = 'accepted', to_user = ${user.id} where id = ${r.id}`;
    return r;
  });
}

/** Owner decision on a drop request or an accepted swap. */
export async function decideRequest(requestId: string, approve: boolean) {
  const s = await db();
  return s.begin(async (tx) => {
    const [r] = await tx<{ id: string; kind: string; status: string; signup_id: string; from_user: string; to_user: string | null; shift_id: string }[]>`
      select r.*, su.shift_id from portal_requests r join portal_signups su on su.id = r.signup_id
      where r.id = ${requestId} for update of r`;
    if (!r || !["open", "accepted"].includes(r.status)) throw new RuleError("That request was already handled.");
    if (!approve) {
      await tx`update portal_requests set status = 'declined', decided_at = now() where id = ${r.id}`;
      return r;
    }
    if (r.kind === "drop") {
      await tx`update portal_signups set status = 'dropped', dropped_at = now() where id = ${r.signup_id}`;
    } else {
      if (r.status !== "accepted" || !r.to_user) throw new RuleError("Nobody has taken this shift yet.");
      // The person taking it must still have an active account, see this event, and have a title that can take the shift.
      const [ok] = await tx<{ senior_ok: boolean }[]>`select portal_can_take(u.id, sh.id) as senior_ok from portal_users u join portal_shifts sh on sh.id = ${r.shift_id}
        where u.id = ${r.to_user} and u.status = 'active' and u.role in ('staff','owner') and portal_sees_event(sh.event_id, u.id)`;
      if (!ok) throw new RuleError("The person who offered to take it can't see this event now. Decline the swap.");
      if (!ok.senior_ok) throw new RuleError("The person who offered to take it has a title that can't take this shift. Decline the swap.");
      await tx`update portal_signups set status = 'dropped', dropped_at = now() where id = ${r.signup_id}`;
      await tx`insert into portal_signups (shift_id, user_id) values (${r.shift_id}, ${r.to_user})`;
    }
    await tx`update portal_requests set status = 'approved', decided_at = now() where id = ${r.id}`;
    return r;
  }).catch((e) => seniorMsg(e, "The person who offered to take it has a title that can't take this shift. Decline the swap."));
}

export async function cancelRequest(user: User, requestId: string) {
  const s = await db();
  await s`update portal_requests set status = 'cancelled', decided_at = now()
          where id = ${requestId} and from_user = ${user.id} and status in ('open','accepted')`;
}

export async function listShifts(eventId: string, userId: string): Promise<ShiftRow[]> {
  const s = await db();
  return s<ShiftRow[]>`
    select sh.*, portal_job_label(sh.id) as job, portal_shift_base_cents(sh.id) as base_cents, portal_shift_bump_cents(sh.id) as bump_cents, portal_shift_title(sh.id) as title_name, portal_shift_role(sh.id) as role_name,
      (select count(*)::int from portal_signups su where su.shift_id = sh.id and su.status = 'active') as taken,
      exists(select 1 from portal_signups su where su.shift_id = sh.id and su.user_id = ${userId} and su.status = 'active') as mine,
      portal_can_take(${userId}, sh.id) as can_take
    from portal_shifts sh where sh.event_id = ${eventId} order by sh.starts_at, sh.job`;
}
