import Link from "next/link";
import { Shell, Card, Flash, btnCls, btnGhostCls, btnDangerCls, Notice } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { mailConfigured, outboxEnabled } from "@/lib/portal/mail";
import { fmtDay, fmtRange } from "@/lib/portal/time";
import { decideAction } from "./actions";

export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const sp = await searchParams;
  const s = await db();
  // Sign-ups nobody approved within 14 days are removed.
  await s`delete from portal_users where status in ('unverified','pending') and role = 'none' and created_at < now() - interval '14 days'`;

  const [{ pending }] = await s<{ pending: number }[]>`select count(*)::int as pending from portal_users where status = 'pending'`;
  const requests = await s<{ id: string; kind: string; status: string; from_name: string; to_name: string | null; title: string; job: string; starts_at: Date; ends_at: Date; note: string }[]>`
    select r.id, r.kind, r.status, f.name as from_name, t.name as to_name, e.title, portal_job_label(sh.id) as job, sh.starts_at, sh.ends_at, r.note
    from portal_requests r join portal_signups su on su.id = r.signup_id join portal_shifts sh on sh.id = su.shift_id
    join portal_events e on e.id = sh.event_id join portal_users f on f.id = r.from_user left join portal_users t on t.id = r.to_user
    where (r.kind = 'drop' and r.status = 'open') or (r.kind = 'swap' and r.status = 'accepted')
    order by sh.starts_at`;
  const events = await s<{ id: string; title: string; starts_on: string; ends_on: string; published: boolean; max_crew: number | null; min_hours: string; slots: number; filled: number; senior_open: number; crew: number; under_min: number }[]>`
    select e.id, e.title, e.starts_on::text, e.ends_on::text, e.published_at is not null as published, e.max_crew, e.min_hours,
      coalesce((select sum(slots) from portal_shifts where event_id = e.id), 0)::int as slots,
      (select count(*) from portal_signups su join portal_shifts sh on sh.id = su.shift_id where sh.event_id = e.id and su.status = 'active')::int as filled,
      coalesce((select sum(sh.slots - (select count(*) from portal_signups su where su.shift_id = sh.id and su.status = 'active'))
                from portal_shifts sh where sh.event_id = e.id and sh.senior_only), 0)::int as senior_open,
      (select count(*) from (select su.user_id from portal_signups su join portal_shifts sh on sh.id = su.shift_id where sh.event_id = e.id and su.status = 'active'
                             union select user_id from portal_event_crew where event_id = e.id) c)::int as crew,
      (select count(*) from (select su.user_id, sum(extract(epoch from sh.ends_at - sh.starts_at)/3600) h from portal_signups su
                             join portal_shifts sh on sh.id = su.shift_id where sh.event_id = e.id and su.status = 'active' group by su.user_id) x
        where e.min_hours > 0 and x.h < e.min_hours)::int as under_min
    from portal_events e where e.ends_on >= (now() at time zone 'America/Phoenix')::date order by e.starts_on`;

  const attention = pending + requests.length + events.reduce((a, e) => a + e.under_min, 0);

  return (
    <Shell title="Admin" back={{ href: "/account", label: "Your dashboard" }}>
      <Flash sp={sp} />
      {!mailConfigured() && (
        <Notice kind="info">Email isn&apos;t set up yet, so nothing is being emailed. {outboxEnabled() ? <Link href="/account/admin/outbox" className="underline">See what would have gone out</Link> : null}</Notice>
      )}

      <Card title={attention ? `Needs you (${attention})` : "Needs you"} tone={attention ? "alert" : undefined}>
        {attention === 0 && <p className="text-gray-400">Nothing waiting on you.</p>}
        {pending > 0 && (
          <p><Link href="/account/admin/people" className="text-[#41C8F5] underline">{pending} sign-up{pending > 1 ? "s" : ""} waiting for approval</Link></p>
        )}
        {requests.map((r) => (
          <div key={r.id} className="rounded-lg border border-white/10 p-3">
            <p className="font-semibold">
              {r.kind === "drop" ? `${r.from_name} wants to drop` : `${r.to_name} wants to take ${r.from_name}'s shift`}
            </p>
            <p className="text-sm text-gray-300">{r.title}: {r.job}, {fmtRange(r.starts_at, r.ends_at)}</p>
            {r.note && <p className="text-sm text-gray-400">Note: {r.note}</p>}
            <div className="mt-2 flex gap-2">
              <form action={decideAction}><input type="hidden" name="request" value={r.id} /><input type="hidden" name="decision" value="approve" /><button className={btnGhostCls}>Approve</button></form>
              <form action={decideAction}><input type="hidden" name="request" value={r.id} /><input type="hidden" name="decision" value="decline" /><button className={btnDangerCls}>Decline</button></form>
            </div>
          </div>
        ))}
        {events.filter((e) => e.under_min > 0).map((e) => (
          <p key={e.id}><Link href={`/account/admin/events/${e.id}`} className="text-[#41C8F5] underline">{e.title}: {e.under_min} crew under {Number(e.min_hours)} hours</Link></p>
        ))}
      </Card>

      <Card title="Upcoming events">
        {events.length === 0 && <p className="text-gray-400">No upcoming events.</p>}
        {events.map((e) => (
          <Link key={e.id} href={`/account/admin/events/${e.id}`} className="block rounded-lg border border-white/10 p-3 hover:border-[#41C8F5]/60">
            <p className="font-semibold">{e.title} {!e.published && <span className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-xs">Draft</span>}</p>
            <p className="text-sm text-gray-300">{e.starts_on === e.ends_on ? fmtDay(e.starts_on) : `${fmtDay(e.starts_on)} to ${fmtDay(e.ends_on)}`}</p>
            <p className="text-sm">
              <span className={e.filled < e.slots ? "text-[#D62828]" : "text-[#41C8F5]"}>{e.filled} of {e.slots} slots filled</span>
              {e.max_crew ? `, crew ${e.crew} of ${e.max_crew}` : `, crew ${e.crew}`}
              {e.senior_open > 0 ? `, ${e.senior_open} senior slot${e.senior_open > 1 ? "s" : ""} open` : ""}
            </p>
          </Link>
        ))}
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/account/admin/people" className={btnCls}>People and invites</Link>
        <Link href="/account/admin/events" className={btnCls}>Events and shifts</Link>
        <Link href="/account/admin/notices" className={btnCls}>Notices</Link>
        <Link href="/account/admin/questions" className={btnCls}>Crew questions</Link>
      </div>
    </Shell>
  );
}
