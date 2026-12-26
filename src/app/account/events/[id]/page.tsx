import { notFound } from "next/navigation";
import { Shell, Card, Flash, btnCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { PayText } from "@/lib/portal/pay-text";
import { db } from "@/lib/portal/db";
import { listShifts, type EventRow } from "@/lib/portal/shifts";
import { fmtDay, fmtDate, fmtTime, hoursBetween } from "@/lib/portal/time";
import { signUpShiftsAction, signUpEventAction } from "../../staff-actions";
import { PickBar } from "@/lib/portal/pick-bar";
import { QuestionFields } from "@/lib/portal/question-fields";
import { eventQuestions, myAnswers, lastAnswers } from "@/lib/portal/questions";

const UUID = /^[0-9a-f-]{36}$/;

export default async function EventPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const me = await requireUser("staff");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  // The owner can look at any event, drafts included, as crew would see it. Nothing can be signed up for in that view.
  const preview = me.role === "owner" && sp.preview === "1";
  const framed = preview && sp.frame === "1";
  const s = await db();
  const [e] = await s<(EventRow & { crew: number; whole: boolean })[]>`
    select e.*, e.starts_on::text as starts_on, e.ends_on::text as ends_on, e.signups_close_on::text as signups_close_on,
      (select count(*)::int from (
         select su.user_id from portal_signups su join portal_shifts sh on sh.id = su.shift_id where sh.event_id = e.id and su.status = 'active'
         union select user_id from portal_event_crew where event_id = e.id) c) as crew,
      exists(select 1 from portal_event_crew where event_id = e.id and user_id = ${me.id}) as whole
    from portal_events e where e.id = ${id} and (e.published_at is not null or ${preview})
      and portal_sees_event(e.id, ${me.id})`;
  if (!e) notFound();
  const shifts = await listShifts(id, me.id);
  // Who is on each shift: full names and titles only, for crew who can see this event.
  const onShift = new Map<string, { name: string; title: string | null }[]>();
  for (const r of await s<{ shift_id: string; name: string; title: string | null }[]>`
    select su.shift_id, u.name, t.name as title from portal_signups su join portal_shifts sh on sh.id = su.shift_id
    join portal_users u on u.id = su.user_id left join portal_crew_titles t on t.id = u.title_id
    where sh.event_id = ${id} and su.status = 'active' order by u.name`) onShift.set(r.shift_id, [...(onShift.get(r.shift_id) ?? []), { name: r.name, title: r.title }]);
  const myHours = shifts.filter((x) => x.mine).reduce((a, x) => a + hoursBetween(x.starts_at, x.ends_at), 0);
  const min = Number(e.min_hours);
  const crewFull = e.max_crew !== null && e.crew >= e.max_crew;
  const onCrew = e.whole || shifts.some((x) => x.mine);
  // This event's questions are asked when someone signs up for it, only the ones they haven't answered.
  const qs = await eventQuestions(id);
  const mine = qs.length ? await myAnswers(me.id) : {};
  const ask = qs.filter((q) => !mine[q.id]);
  const before = ask.length ? await lastAnswers(me.id, ask, mine) : {};
  const askBox = ask.length > 0 && (
    <Card title="Before you sign up">
      <p className="text-sm text-gray-300">Answer these for {e.title}. You only answer them once.</p>
      <QuestionFields questions={ask} answers={mine} suggested={before} />
    </Card>
  );

  const days = new Map<string, typeof shifts>();
  for (const sh of shifts) {
    const key = fmtDate(sh.starts_at);
    days.set(key, [...(days.get(key) ?? []), sh]);
  }
  const here = `/account/events/${id}`;

  const canPick = !preview && shifts.some((sh) => !sh.mine && sh.can_take && new Date(sh.starts_at) >= new Date() && sh.slots - sh.taken > 0 && !(crewFull && !onCrew));

  return (
    <Shell title={e.title} back={framed ? undefined : preview ? { href: `/account/admin/events/${id}`, label: "Back to the event" } : { href: "/account", label: "Dashboard" }}>
      {framed && <style>{"body > *:not(main) { display: none !important; } body > main main { padding-top: 1.5rem !important; }"}</style>}
      {preview && (
        <div role="status" className="rounded-lg border border-[#41C8F5]/60 bg-[#0C7499]/20 p-3 text-sm text-[#ECECEC]">
          Preview: this is what crew see{e.published_at ? "" : " once you publish"}. Sign-up buttons do nothing here.
        </div>
      )}
      <Flash sp={sp} />
      <Card>
        <p>{e.starts_on === e.ends_on ? fmtDay(e.starts_on) : `${fmtDay(e.starts_on)} to ${fmtDay(e.ends_on)}`}{e.location ? `, ${e.location}` : ""}</p>
        {e.details && <p className="whitespace-pre-line text-sm text-gray-300">{e.details}</p>}
        <ul className="list-disc space-y-1 pl-5 text-sm text-gray-300">
          {min > 0 && <li>Everyone works at least {min} hours over the event. You have {myHours.toFixed(1)}.</li>}
          {e.max_crew && <li>Crew: {e.crew} of {e.max_crew} spots taken{crewFull && !onCrew ? ", so the crew is full" : ""}.</li>}
          {shifts.some((x) => !x.can_take && !x.mine) && <li>Some shifts are for other titles. Your title is set by Altered Combat.</li>}
          {e.signups_close_on && <li>Sign-ups close after {fmtDay(e.signups_close_on)}.</li>}
          <li>Times are Arizona time.</li>
        </ul>
      </Card>

      {e.signup_mode !== "shift" && (
        <Card title="Work the whole event">
          {e.whole ? <p>You&apos;re signed up for the whole event.</p> : (
            <form action={signUpEventAction}>
              <input type="hidden" name="event" value={id} />
              <input type="hidden" name="return" value={here} />
              {askBox}
              <button className={btnCls} disabled={preview || (crewFull && !onCrew)}>Sign up for the whole event</button>
            </form>
          )}
        </Card>
      )}

      {e.signup_mode !== "event" && (
      <form id="pick-shifts" action={signUpShiftsAction} className="space-y-5">
      <input type="hidden" name="return" value={here} />
      {[...days.entries()].map(([day, list]) => (
        <Card key={day} title={day}>
          {list.map((sh) => {
            const open = sh.slots - sh.taken;
            const blockedSenior = !sh.can_take && !sh.mine;
            const past = new Date(sh.starts_at) < new Date();
            return (
              <div key={sh.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3">
                <div>
                  <p className="font-semibold">{sh.job}</p>
                  <p className="text-sm text-gray-300">{fmtTime(sh.starts_at)} to {fmtTime(sh.ends_at)} ({hoursBetween(sh.starts_at, sh.ends_at).toFixed(1)} h), {open} of {sh.slots} open</p>
                  <PayText p={sh} />
                  {(onShift.get(sh.id) ?? []).length > 0 && (
                    <p className="text-sm text-gray-300">On it: {(onShift.get(sh.id) ?? []).map((x) => x.title ? `${x.name} (${x.title})` : x.name).join(", ")}</p>
                  )}
                </div>
                {sh.mine ? <span className="text-sm text-[#41C8F5]">You&apos;re on it</span>
                  : past ? <span className="text-sm text-gray-500">Started</span>
                  : blockedSenior ? <span className="text-sm text-gray-500">For {sh.title_name}</span>
                  : open <= 0 ? <span className="text-sm text-gray-500">Full</span>
                  : crewFull && !onCrew ? <span className="text-sm text-gray-500">Crew full</span>
                  : (
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm hover:border-[#41C8F5]">
                      <input type="checkbox" name="shift" value={sh.id} data-hours={hoursBetween(sh.starts_at, sh.ends_at)} disabled={preview} className="h-5 w-5 accent-[#41C8F5]" />
                      Pick
                    </label>
                  )}
              </div>
            );
          })}
        </Card>
      ))}
      {(canPick || preview) && askBox}
      {(canPick || preview) && <PickBar formId="pick-shifts" have={myHours} min={min} disabled={preview} />}
      </form>
      )}
    </Shell>
  );
}
