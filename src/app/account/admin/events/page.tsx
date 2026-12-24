import Link from "next/link";
import { Shell, Card, Flash, btnCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDay } from "@/lib/portal/time";

type Row = { id: string; title: string; location: string; starts_on: string; ends_on: string; published: boolean; past: boolean; slots: number; filled: number };

export default async function Events({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const sp = await searchParams;
  const s = await db();
  // Current until the event's last day is over in Phoenix time.
  const events = await s<(Row & { first_start: Date | null })[]>`
    select e.id, e.title, e.location, e.starts_on::text, e.ends_on::text, e.published_at is not null as published,
      e.ends_on < (now() at time zone 'America/Phoenix')::date as past,
      coalesce((select sum(sh.slots) from portal_shifts sh where sh.event_id = e.id), 0)::int as slots,
      (select count(*) from portal_signups su join portal_shifts sh on sh.id = su.shift_id
        where sh.event_id = e.id and su.status = 'active')::int as filled,
      (select min(sh.starts_at) from portal_shifts sh where sh.event_id = e.id) as first_start
    from portal_events e
    -- Soonest first: by date, then the first shift's start time. An event with no shifts yet sorts last on its date.
    order by past, e.starts_on, (select min(sh.starts_at) from portal_shifts sh where sh.event_id = e.id) nulls last, e.title`;
  const current = events.filter((e) => !e.past);
  // Past events: most recent first.
  const past = events.filter((e) => e.past).sort((a, b) => (a.ends_on < b.ends_on ? 1 : a.ends_on > b.ends_on ? -1 : 0));
  return (
    <Shell title="Events and shifts" back={{ href: "/account/admin", label: "Admin" }}>
      <Flash sp={sp} />
      <Link href="/account/admin/events/new" className={btnCls + " w-full sm:w-auto"}>Add an event</Link>
      <Card>
        <h2 className="text-lg font-semibold text-[#41C8F5]">Current and upcoming events</h2>
        {current.length === 0 && <p className="text-gray-400">No upcoming events.</p>}
        <ul className="divide-y divide-white/10">
          {current.map((e) => (
            <li key={e.id}>
              <Link href={`/account/admin/events/${e.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-[#41C8F5]">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{e.title}</span>
                  <span className="block text-sm text-gray-400">
                    {fmtDay(e.starts_on)}{e.ends_on !== e.starts_on ? ` to ${fmtDay(e.ends_on)}` : ""}
                    {e.slots > 0 ? `, ${e.filled} of ${e.slots} slot${e.slots === 1 ? "" : "s"} filled` : ", no shifts yet"}
                  </span>
                </span>
                <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${e.published ? "bg-[#0C7499]/40 text-cyan-100" : "bg-white/10 text-gray-300"}`}>
                  {e.published ? "Published" : "Draft"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
        <details className="rounded-xl border border-white/10 bg-[#1A2129] p-4 text-[#ECECEC] sm:p-5">
          <summary className="cursor-pointer text-lg font-semibold text-[#41C8F5]">Past events ({past.length})</summary>
          {past.length === 0 && <p className="mt-2 text-sm text-gray-400">No past events yet.</p>}
          <ul className="mt-2 divide-y divide-white/10">
            {past.map((e) => (
              <li key={e.id}>
                <Link href={`/account/admin/events/${e.id}`} className="block py-2 text-sm hover:text-[#41C8F5]">
                  {e.title} <span className="text-gray-400">{fmtDay(e.starts_on)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
    </Shell>
  );
}
