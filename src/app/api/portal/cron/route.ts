import { db, isPortalConfigured } from "@/lib/portal/db";
import { sendMany } from "@/lib/portal/mail";
import { fmtRange } from "@/lib/portal/time";
import { safeEqual } from "@/lib/portal/crypto";
import { detailsBlock, announceEvent } from "@/lib/portal/notify";
import { siteUrl } from "@/lib/portal/request";

export const dynamic = "force-dynamic";

// Runs once a day (see vercel.json): day-before shift reminders and cleanup.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") || "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response("Not allowed", { status: 401 });
  if (!isPortalConfigured()) return Response.json({ skipped: "not configured" });
  const s = await db();
  const due = await s<{ id: string; email: string; name: string; title: string; location: string; job: string; starts_at: Date; ends_at: Date; details: string }[]>`
    select su.id, u.email, u.name, e.title, e.location, e.details, portal_job_label(sh.id) as job, sh.starts_at, sh.ends_at
    from portal_signups su join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id
    join portal_users u on u.id = su.user_id
    where su.status = 'active' and su.reminder_sent_at is null and u.status = 'active'
      and (sh.starts_at at time zone 'America/Phoenix')::date = (now() at time zone 'America/Phoenix')::date + 1`;
  await sendMany(due.map((d) => ({
    to: d.email,
    subject: `Tomorrow: ${d.title}, ${d.job}`,
    text: `Hi ${d.name || "there"},\n\nReminder: you work ${d.job} at ${d.title} tomorrow, ${fmtRange(d.starts_at, d.ends_at)} (Arizona time).${d.location ? `\nWhere: ${d.location}` : ""}${detailsBlock(d.details)}\n\nIf something came up, open your dashboard to drop or swap.`,
  })));
  if (due.length) await s`update portal_signups set reminder_sent_at = now() where id in ${s(due.map((d) => d.id))}`;
  // Head starts that have ended: the event already shows to everyone by time alone. This sends the rest their email, once.
  const opened = await s<{ id: string }[]>`update portal_events set opened_announced_at = now()
    where published_at is not null and announce and opens_to_all_at <= now() and opened_announced_at is null returning id`;
  let openedEmails = 0;
  for (const e of opened) openedEmails += await announceEvent(e.id, await siteUrl()).catch((err) => { console.error(err); return 0; });
  await s`delete from portal_users where status in ('unverified','pending') and role = 'none' and created_at < now() - interval '14 days'`;
  await s`delete from portal_sessions where expires_at < now()`;
  await s`delete from portal_tokens where expires_at < now() - interval '30 days'`;
  await s`delete from portal_rate where window_start < now() - interval '2 days'`;
  return Response.json({ reminders: due.length, opened: opened.length, openedEmails });
}
