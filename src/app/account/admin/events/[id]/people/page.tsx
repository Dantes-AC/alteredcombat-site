import { notFound } from "next/navigation";
import Link from "next/link";
import { Shell, Card, Flash, btnCls, btnGhostCls, inputCls, labelCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtWhen } from "@/lib/portal/time";
import { TickByTitle } from "@/lib/portal/tick-seniors";
import { saveHeadStartAction, endHeadStartAction } from "../../../actions";

const UUID = /^[0-9a-f-]{36}$/;
type Row = { id: string; name: string; title: string | null; title_id: string | null; hours: string | null; whole: boolean; sees: boolean; head_start: boolean };

/** Who is working this event, who hasn't signed up yet, and the optional head start. */
export default async function EventPeople({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const s = await db();
  const [ev] = await s<{ title: string; published: boolean; starts_on: string; opens_to_all_at: Date | null }[]>`
    select title, published_at is not null as published, starts_on::text, opens_to_all_at from portal_events where id = ${id}`;
  if (!ev) notFound();
  const crew = await s<Row[]>`
    select u.id, u.name, t.name as title, u.title_id, portal_sees_event(${id}, u.id) as sees,
      coalesce((select i.head_start from portal_event_invites i where i.event_id = ${id} and i.user_id = u.id), false) as head_start,
      (select sum(extract(epoch from (sh.ends_at - sh.starts_at)) / 3600) from portal_signups su join portal_shifts sh on sh.id = su.shift_id
        where sh.event_id = ${id} and su.user_id = u.id and su.status = 'active') as hours,
      exists(select 1 from portal_event_crew c where c.event_id = ${id} and c.user_id = u.id) as whole
    from portal_users u left join portal_crew_titles t on t.id = u.title_id
    where u.status = 'active' and u.role = 'staff' order by u.name`;
  const working = crew.filter((c) => c.whole || Number(c.hours || 0) > 0);
  const notYet = crew.filter((c) => !working.includes(c));
  const headOn = ev.opens_to_all_at !== null && new Date(ev.opens_to_all_at) > new Date();
  const tag = (c: Row) => c.title ? <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-xs">{c.title}</span> : null;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const day = ev.opens_to_all_at ? new Date(ev.opens_to_all_at).toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }) : "";
  const canSet = !ev.published || headOn;

  return (
    <Shell title="People" back={{ href: `/account/admin/events/${id}`, label: ev.title }}>
      <Flash sp={sp} />
      <p className="text-sm text-gray-300">
        {headOn ? `Head start: only the people picked below see ${ev.title} until ${fmtWhen(ev.opens_to_all_at!)}. Then every active crew member does.`
          : `Every active crew member sees ${ev.title}${ev.published ? "" : " once you publish it"}.`}{" "}
        To add someone to your crew, use the <Link href="/account/admin/people" className="text-[#41C8F5] underline">crew list</Link>.
      </p>

      <Card title={`Signed up (${working.length})`}>
        {working.length === 0 && <p className="text-gray-400">Nobody yet.</p>}
        <ul className="divide-y divide-white/10">
          {working.map((c) => (
            <li key={c.id} className="py-2">
              <span className="font-medium">{c.name}</span>{tag(c)}
              <span className="block text-sm text-gray-400">{c.whole ? "Whole event" : `${Number(c.hours).toFixed(1)} h signed up`}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title={`Not signed up yet (${notYet.length})`}>
        {notYet.length === 0 ? <p className="text-gray-400">Everyone on your crew list has signed up.</p> : (
          <ul className="divide-y divide-white/10">
            {notYet.map((c) => (
              <li key={c.id} className="py-2">
                <span className="font-medium">{c.name}</span>{tag(c)}
                {headOn && !c.sees && <span className="block text-sm text-gray-400">Sees it {fmtWhen(ev.opens_to_all_at!)}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Head start (optional)">
        {!canSet ? (
          <p className="text-gray-300">{ev.title} is open to every active crew member.</p>
        ) : (
          <>
            <p className="text-sm text-gray-300">
              {headOn ? "The people ticked here see this event first. It opens to everyone else on the day below, at 7:00 AM Arizona time, even if an email is late."
                : "Off. Turn it on to let the people you tick see this event first, then everyone else on a day you choose. Anyone on its shifts always sees it."}
            </p>
            <form id="head-start" action={saveHeadStartAction} className="space-y-3">
              <input type="hidden" name="event" value={id} />
              <TickByTitle formId="head-start" titles={[...new Map(crew.filter((c) => c.title_id && c.title).map((c) => [c.title_id!, { id: c.title_id!, name: c.title! }])).values()]} />
              <div className="grid gap-1 sm:grid-cols-2">
                {crew.map((c) => (
                  <label key={c.id} className="flex min-h-11 items-center gap-2 rounded-lg px-2 hover:bg-white/5">
                    <input type="checkbox" name="user" value={c.id} defaultChecked={c.head_start} data-title={c.title_id ?? ""} className="h-5 w-5 accent-[#41C8F5]" />
                    {c.name}{tag(c)}
                  </label>
                ))}
              </div>
              <label className="block max-w-xs"><span className={labelCls}>Opens to everyone on</span>
                <input type="date" name="day" required min={today} max={ev.starts_on} defaultValue={day} className={inputCls + " py-2"} /></label>
              <button className={btnCls}>{headOn ? "Save head start" : "Turn on head start"}</button>
            </form>
            {headOn && (
              <form action={endHeadStartAction}>
                <input type="hidden" name="event" value={id} />
                <button className={btnGhostCls}>{ev.published ? "Open to everyone now" : "Turn off head start"}</button>
              </form>
            )}
          </>
        )}
      </Card>
    </Shell>
  );
}
