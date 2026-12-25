import { notFound } from "next/navigation";
import { Send } from "lucide-react";
import { Shell, Card, Flash, btnCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { chaseList } from "@/lib/portal/chase";
import { fmtDate, fmtTime } from "@/lib/portal/time";
import { chaseAction } from "../../../chase-actions";

const UUID = /^[0-9a-f-]{36}$/;

/** Shows who would get the "open shifts" email and what it lists, before anything is sent. */
export default async function ChasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const list = await chaseList(id);
  if (!list) notFound();
  const s = await db();
  const [last] = await s<{ created_at: Date; people: string }[]>`
    select created_at, detail->>'people' as people from portal_audit where action = 'event.chased' and detail->>'event' = ${id} order by created_at desc limit 1`;
  const { event: e, openShifts, targets, min } = list;
  const spots = openShifts.reduce((a, x) => a + x.open, 0);

  return (
    <Shell title="Fill open spots" back={{ href: `/account/admin/events/${id}`, label: "Back to the event" }}>
      <Flash sp={sp} />
      <Card>
        <p>{e.title} has {spots} open {spots === 1 ? "spot" : "spots"} across {openShifts.length} {openShifts.length === 1 ? "shift" : "shifts"}.</p>
        <p className="text-sm text-gray-300">
          This emails this event&apos;s crew who haven&apos;t signed up{min > 0 ? `, or have fewer than ${min} hours,` : ""} with the open shifts each of them can take. Nothing goes out until you press Send.
          {last && ` Last sent ${fmtDate(last.created_at)} at ${fmtTime(last.created_at)} to ${last.people}.`}
        </p>
      </Card>

      {!e.published_at ? (
        <Card><p>This event is still a draft. Publish it first, then come back here.</p></Card>
      ) : targets.length === 0 ? (
        <Card><p>{openShifts.length ? "Everyone who could take these shifts is already set." : "Every shift is full."} No one to email.</p></Card>
      ) : (
        <form action={chaseAction}>
          <input type="hidden" name="event" value={id} />
          <Card title={`Who gets it (${targets.length})`}>
            <ul className="divide-y divide-white/10">
              {targets.map((t) => (
                <li key={t.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <input type="hidden" name="to" value={t.id} />
                  <span className="font-medium">{t.name}</span>
                  <span className="text-sm text-gray-300">{t.why === "short on hours" ? `${t.hours.toFixed(1)} of ${min} hours` : "Not signed up"}, {t.shifts.length} open {t.shifts.length === 1 ? "shift" : "shifts"} they can take</span>
                </li>
              ))}
            </ul>
            <button className={`${btnCls} inline-flex items-center gap-2`}><Send className="h-4 w-4" aria-hidden /> Send to {targets.length} {targets.length === 1 ? "person" : "people"}</button>
          </Card>
        </form>
      )}

      {openShifts.length > 0 && (
        <Card>
          <details>
          <summary className="cursor-pointer font-semibold text-white">Open shifts in the email ({openShifts.length})</summary>
          <p className="mt-2 text-sm text-gray-300">Each person only sees the ones they can take.</p>
          <ul className="mt-2 space-y-1 text-sm">
            {openShifts.map((x) => (
              <li key={x.id}>{fmtDate(x.starts_at)}, {fmtTime(x.starts_at)} to {fmtTime(x.ends_at)}: {x.job}, {x.open} open</li>
            ))}
          </ul>
          </details>
        </Card>
      )}
    </Shell>
  );
}
