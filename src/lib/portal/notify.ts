import "server-only";
import { db } from "./db";
import { sendMany, sendMail } from "./mail";
import { fmtDay, fmtRange, TZ } from "./time";

function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

type IcsEvent = { uid: string; title: string; location: string; start: Date; end: Date; details?: string; sequence?: number };

/** One calendar file holding one or more shifts. */
export function shiftsIcs(list: IcsEvent[]): string {
  const esc = (v: string) => v.replace(/[\\,;]/g, (m) => "\\" + m).replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Altered Combat//Staff Portal//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    ...list.flatMap((o) => [
      "BEGIN:VEVENT", `UID:${o.uid}@alteredcombat.com`, `DTSTAMP:${icsDate(new Date())}`, ...(o.sequence ? [`SEQUENCE:${o.sequence}`] : []),
      `DTSTART:${icsDate(o.start)}`, `DTEND:${icsDate(o.end)}`, `SUMMARY:${esc(o.title)}`,
      `LOCATION:${esc(o.location)}`, `DESCRIPTION:${esc(o.details || "")}`, "END:VEVENT",
    ]),
    "END:VCALENDAR", "",
  ].join("\r\n");
}

export function shiftIcs(opts: IcsEvent): string {
  return shiftsIcs([opts]);
}

/** The event's "Details for crew" text, as a block for an email. Empty when there is none. */
export function detailsBlock(details: string | null | undefined): string {
  const d = (details || "").trim();
  return d ? `\n\nDetails for crew:\n${d}` : "";
}

async function detailsForSignup(signupId: string): Promise<string> {
  const s = await db();
  const [r] = await s<{ details: string }[]>`select e.details from portal_signups su join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id where su.id = ${signupId}`;
  return r?.details || "";
}

export function googleCalLink(title: string, start: Date, end: Date, location: string): string {
  const p = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${icsDate(start)}/${icsDate(end)}`, location, ctz: TZ });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

export async function activeStaffEmails(): Promise<{ email: string; name: string }[]> {
  const s = await db();
  return s<{ email: string; name: string }[]>`select email, name from portal_users where status = 'active' and role = 'staff'`;
}

/** The crew invited to an event, who are active staff. */
export async function eventCrewEmails(eventId: string, onlyNotEmailed = false): Promise<{ id: string; email: string; name: string }[]> {
  const s = await db();
  return s<{ id: string; email: string; name: string }[]>`
    select u.id, u.email, u.name from portal_event_invites i join portal_users u on u.id = i.user_id
    where i.event_id = ${eventId} and u.status = 'active' and u.role = 'staff' and (${!onlyNotEmailed} or i.emailed_at is null)`;
}

/** Tells the event's invited crew about it, once each. Returns how many were emailed. */
export async function announceEvent(eventId: string, base: string, opts: { onlyUsers?: string[] } = {}) {
  const s = await db();
  const [e] = await s<{ id: string; title: string; location: string; starts_on: string; ends_on: string; published_at: Date | null }[]>`
    select id, title, location, starts_on::text, ends_on::text, published_at from portal_events where id = ${eventId}`;
  if (!e || !e.published_at) return 0;
  let people = await eventCrewEmails(eventId, true);
  if (opts.onlyUsers) people = people.filter((p) => opts.onlyUsers!.includes(p.id));
  if (!people.length) return 0;
  await s`update portal_events set announced_at = coalesce(announced_at, now()) where id = ${eventId}`;
  await s`update portal_event_invites set emailed_at = now() where event_id = ${eventId} and user_id in ${s(people.map((p) => p.id))}`;
  const when = e.starts_on === e.ends_on ? fmtDay(e.starts_on) : `${fmtDay(e.starts_on)} to ${fmtDay(e.ends_on)}`;
  await sendMany(people.map((p) => ({
    to: p.email,
    subject: `You're invited to work ${e.title}`,
    text: `Hi ${p.name || "there"},\n\nYou're invited to work this event:\n\n${e.title}\n${when}${e.location ? `\n${e.location}` : ""}\n\nSee the shifts and sign up if you want to work it:\n${base}/account/events/${e.id}`,
  })));
  return people.length;
}

export async function confirmShift(opts: { to: string; name: string; signupId: string; eventTitle: string; job: string; location: string; start: Date; end: Date; base: string }) {
  await confirmShifts({ to: opts.to, name: opts.name, eventTitle: opts.eventTitle, location: opts.location, base: opts.base,
    shifts: [{ signupId: opts.signupId, job: opts.job, start: opts.start, end: opts.end }] });
}

/** One confirmation email for one or more shifts at the same event, with one calendar file holding them all. */
export async function confirmShifts(opts: { to: string; name: string; eventTitle: string; location: string; base: string; shifts: { signupId: string; job: string; start: Date; end: Date }[] }) {
  if (!opts.shifts.length) return;
  const list = [...opts.shifts].sort((a, b) => a.start.getTime() - b.start.getTime());
  const details = await detailsForSignup(list[0].signupId);
  const one = list.length === 1;
  const lines = list.map((x) => `- ${fmtRange(x.start, x.end)}: ${x.job}`).join("\n");
  const gcal = one ? `Add it to Google Calendar: ${googleCalLink(`${opts.eventTitle}: ${list[0].job}`, list[0].start, list[0].end, opts.location)}\nThe calendar file is attached for Apple Calendar and Outlook.`
    : "The attached calendar file adds all of them to Google Calendar, Apple Calendar, or Outlook.";
  await sendMail({
    to: opts.to,
    subject: one ? `You're on: ${opts.eventTitle}, ${fmtRange(list[0].start, list[0].end)}` : `You're on ${list.length} shifts: ${opts.eventTitle}`,
    text: `Hi ${opts.name || "there"},\n\n${one ? `You're signed up for ${list[0].job} at ${opts.eventTitle}, ${fmtRange(list[0].start, list[0].end)} (Arizona time).` : `You're signed up for these shifts at ${opts.eventTitle} (Arizona time):\n${lines}`}${opts.location ? `\nWhere: ${opts.location}` : ""}${detailsBlock(details)}\n\n${gcal}\n\nNeed to drop or swap? Use your dashboard: ${opts.base}/account`,
    ics: { filename: one ? "shift.ics" : "shifts.ics", content: shiftsIcs(list.map((x) => ({ uid: x.signupId, title: `${opts.eventTitle}: ${x.job}`, location: opts.location, start: x.start, end: x.end, details }))) },
  });
}

/** Tells someone on a shift that its day or time moved. Same calendar entry id, so the file replaces the old one. */
export async function shiftMoved(opts: { to: string; name: string; signupId: string; eventTitle: string; job: string; location: string; oldStart: Date; oldEnd: Date; start: Date; end: Date; base: string }) {
  const title = `${opts.eventTitle}: ${opts.job}`;
  const details = await detailsForSignup(opts.signupId);
  await sendMail({
    to: opts.to,
    subject: `Shift time changed: ${opts.eventTitle}, now ${fmtRange(opts.start, opts.end)}`,
    text: `Hi ${opts.name || "there"},\n\nYour shift at ${opts.eventTitle} has a new day or time.\n\nWas: ${fmtRange(opts.oldStart, opts.oldEnd)}\nNow: ${fmtRange(opts.start, opts.end)} (Arizona time)\nShift: ${opts.job}${opts.location ? `\nWhere: ${opts.location}` : ""}${detailsBlock(details)}\n\nAdd the new time to Google Calendar: ${googleCalLink(title, opts.start, opts.end, opts.location)}\nThe attached calendar file replaces the old one in Apple Calendar and Outlook.\n\nIf the new time doesn't work for you, use your dashboard to drop or swap: ${opts.base}/account`,
    ics: { filename: "shift.ics", content: shiftIcs({ uid: opts.signupId, title, location: opts.location, start: opts.start, end: opts.end, details, sequence: Math.floor(Date.now() / 1000) }) },
  });
}
