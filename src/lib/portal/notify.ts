import "server-only";
import { db } from "./db";
import { sendMany, sendMail } from "./mail";
import { fmtDay, fmtRange, TZ } from "./time";

function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function shiftIcs(opts: { uid: string; title: string; location: string; start: Date; end: Date; details?: string; sequence?: number }): string {
  const esc = (v: string) => v.replace(/[\\,;]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Altered Combat//Staff Portal//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:${opts.uid}@alteredcombat.com`, `DTSTAMP:${icsDate(new Date())}`, ...(opts.sequence ? [`SEQUENCE:${opts.sequence}`] : []),
    `DTSTART:${icsDate(opts.start)}`, `DTEND:${icsDate(opts.end)}`, `SUMMARY:${esc(opts.title)}`,
    `LOCATION:${esc(opts.location)}`, `DESCRIPTION:${esc(opts.details || "")}`, "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

export function googleCalLink(title: string, start: Date, end: Date, location: string): string {
  const p = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${icsDate(start)}/${icsDate(end)}`, location, ctz: TZ });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

export async function activeStaffEmails(): Promise<{ email: string; name: string }[]> {
  const s = await db();
  return s<{ email: string; name: string }[]>`select email, name from portal_users where status = 'active' and role = 'staff'`;
}

export async function announceEvent(eventId: string, base: string) {
  const s = await db();
  const [e] = await s<{ id: string; title: string; location: string; starts_on: string; ends_on: string; announced_at: Date | null }[]>`
    update portal_events set announced_at = now() where id = ${eventId} and announced_at is null and published_at is not null
    returning id, title, location, starts_on::text, ends_on::text, announced_at`;
  if (!e) return 0;
  const people = await activeStaffEmails();
  const when = e.starts_on === e.ends_on ? fmtDay(e.starts_on) : `${fmtDay(e.starts_on)} to ${fmtDay(e.ends_on)}`;
  await sendMany(people.map((p) => ({
    to: p.email,
    subject: `New event added: ${e.title}`,
    text: `Hi ${p.name || "there"},\n\nA new event was added to the staff portal.\n\n${e.title}\n${when}${e.location ? `\n${e.location}` : ""}\n\nSee the shifts and sign up if you want to work it:\n${base}/account/events/${e.id}`,
  })));
  return people.length;
}

export async function confirmShift(opts: { to: string; name: string; signupId: string; eventTitle: string; job: string; location: string; start: Date; end: Date; base: string }) {
  const title = `${opts.eventTitle}: ${opts.job}`;
  await sendMail({
    to: opts.to,
    subject: `You're on: ${opts.eventTitle}, ${fmtRange(opts.start, opts.end)}`,
    text: `Hi ${opts.name || "there"},\n\nYou're signed up for ${opts.job} at ${opts.eventTitle}, ${fmtRange(opts.start, opts.end)} (Arizona time).${opts.location ? `\nWhere: ${opts.location}` : ""}\n\nAdd it to Google Calendar: ${googleCalLink(title, opts.start, opts.end, opts.location)}\nThe calendar file is attached for Apple Calendar and Outlook.\n\nNeed to drop or swap? Use your dashboard: ${opts.base}/account`,
    ics: { filename: "shift.ics", content: shiftIcs({ uid: opts.signupId, title, location: opts.location, start: opts.start, end: opts.end }) },
  });
}

/** Tells someone on a shift that its day or time moved. Same calendar entry id, so the file replaces the old one. */
export async function shiftMoved(opts: { to: string; name: string; signupId: string; eventTitle: string; job: string; location: string; oldStart: Date; oldEnd: Date; start: Date; end: Date; base: string }) {
  const title = `${opts.eventTitle}: ${opts.job}`;
  await sendMail({
    to: opts.to,
    subject: `Shift time changed: ${opts.eventTitle}, now ${fmtRange(opts.start, opts.end)}`,
    text: `Hi ${opts.name || "there"},\n\nYour shift at ${opts.eventTitle} has a new day or time.\n\nWas: ${fmtRange(opts.oldStart, opts.oldEnd)}\nNow: ${fmtRange(opts.start, opts.end)} (Arizona time)\nShift: ${opts.job}${opts.location ? `\nWhere: ${opts.location}` : ""}\n\nAdd the new time to Google Calendar: ${googleCalLink(title, opts.start, opts.end, opts.location)}\nThe attached calendar file replaces the old one in Apple Calendar and Outlook.\n\nIf the new time doesn't work for you, use your dashboard to drop or swap: ${opts.base}/account`,
    ics: { filename: "shift.ics", content: shiftIcs({ uid: opts.signupId, title, location: opts.location, start: opts.start, end: opts.end, sequence: Math.floor(Date.now() / 1000) }) },
  });
}
