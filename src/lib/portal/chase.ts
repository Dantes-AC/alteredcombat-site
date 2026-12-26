import "server-only";
import { db } from "./db";
import { fmtRange, hoursBetween } from "./time";

export type OpenShift = { id: string; job: string; starts_at: Date; ends_at: Date; open: number; senior_only: boolean };
export type ChaseTarget = { id: string; name: string; email: string; hours: number; why: "not signed up" | "short on hours"; shifts: OpenShift[] };

/** Who to remind about open spots at an event, and the open shifts each person could take. */
export async function chaseList(eventId: string) {
  const s = await db();
  const [e] = await s<{ id: string; title: string; min_hours: string; published_at: Date | null; signup_mode: string }[]>`
    select id, title, min_hours, published_at, signup_mode from portal_events where id = ${eventId}`;
  if (!e) return null;
  const open = await s<OpenShift[]>`
    select sh.id, portal_job_label(sh.id) as job, sh.starts_at, sh.ends_at, sh.senior_only,
      sh.slots - (select count(*)::int from portal_signups su where su.shift_id = sh.id and su.status = 'active') as open
    from portal_shifts sh where sh.event_id = ${eventId} and sh.starts_at > now()
    order by sh.starts_at`;
  const openShifts = open.filter((x) => x.open > 0);
  const people = await s<{ id: string; name: string; email: string; senior: boolean; hours: string | null; whole: boolean }[]>`
    select u.id, u.name, u.email, u.senior,
      (select sum(extract(epoch from (sh.ends_at - sh.starts_at)) / 3600) from portal_signups su join portal_shifts sh on sh.id = su.shift_id
        where sh.event_id = ${eventId} and su.user_id = u.id and su.status = 'active') as hours,
      exists(select 1 from portal_event_crew c where c.event_id = ${eventId} and c.user_id = u.id) as whole
    from portal_users u
    where u.status = 'active' and u.role = 'staff' and portal_sees_event(${eventId}, u.id) order by u.name`;
  const min = Number(e.min_hours) || 0;
  // Which shifts each person's title can take, from the crew list's title table.
  const can = new Set((await s<{ k: string }[]>`select u.id || ':' || sh.id as k from portal_users u join portal_shifts sh on sh.event_id = ${eventId}
    where u.status = 'active' and u.role = 'staff' and portal_can_take(u.id, sh.id)`).map((r) => r.k));
  const targets: ChaseTarget[] = [];
  for (const p of people) {
    if (p.whole) continue;
    const hours = Number(p.hours || 0);
    const why = hours === 0 ? "not signed up" : min > 0 && hours < min ? "short on hours" : null;
    if (!why) continue;
    const mine = await s<{ shift_id: string }[]>`select su.shift_id from portal_signups su join portal_shifts sh on sh.id = su.shift_id where sh.event_id = ${eventId} and su.user_id = ${p.id} and su.status = 'active'`;
    const taken = new Set(mine.map((m) => m.shift_id));
    const shifts = openShifts.filter((x) => !taken.has(x.id) && can.has(`${p.id}:${x.id}`));
    if (shifts.length) targets.push({ id: p.id, name: p.name, email: p.email, hours, why, shifts });
  }
  return { event: e, min, openShifts, targets };
}

export function chaseEmail(title: string, min: number, t: ChaseTarget, link: string) {
  const lines = t.shifts.slice(0, 15).map((x) => `- ${fmtRange(x.starts_at, x.ends_at)}: ${x.job} (${x.open} open, ${hoursBetween(x.starts_at, x.ends_at).toFixed(1)} h)`);
  const more = t.shifts.length > 15 ? `\n...and ${t.shifts.length - 15} more on the event page.` : "";
  const lead = t.why === "short on hours"
    ? `You have ${t.hours.toFixed(1)} of the ${min} hours each person works at ${title}. These shifts are still open:`
    : `${title} still has open shifts, and we'd love to have you on the crew:`;
  return {
    to: t.email,
    subject: `Open shifts: ${title}`,
    text: `Hi ${t.name || "there"},\n\n${lead}\n\n${lines.join("\n")}${more}\n\nTimes are Arizona time. Pick the ones you want here:\n${link}`,
  };
}
