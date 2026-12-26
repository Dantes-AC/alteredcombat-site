import { QuestionFields } from "@/lib/portal/question-fields";
import { questionsForUser, myAnswers, lastAnswers, eventQuestions, type Question } from "@/lib/portal/questions";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SettingsMenu } from "@/lib/portal/settings-menu";
import { PayText } from "@/lib/portal/pay-text";
import type { PayBits } from "@/lib/portal/pay";
import { menuItemCls, Shell, Card, Flash, btnCls, btnGhostCls, btnDangerCls, NotReady, Notice } from "@/lib/portal/ui";
import { isPortalConfigured, db } from "@/lib/portal/db";
import { currentUser, pendingMfaUser } from "@/lib/portal/auth";
import { fmtDay, fmtRange, hoursBetween } from "@/lib/portal/time";
import { logoutAction, saveMyAnswersAction } from "./actions";
import { dropAction, offerSwapAction, acceptSwapAction, cancelRequestAction, readNoticeAction } from "./staff-actions";

type MyShift = { signup_id: string; event_id: string; title: string; location: string; job: string; starts_at: Date; ends_at: Date; min_hours: string; req_id: string | null; req_kind: string | null; req_status: string | null } & PayBits;

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (!isPortalConfigured()) return <NotReady />;
  const me = await currentUser();
  if (!me) redirect((await pendingMfaUser()) ? "/account/two-step" : "/account/login");
  const sp = await searchParams;
  const signOut = (
    <form action={logoutAction} className="pt-2"><button className="text-sm text-gray-400 hover:underline">Sign out</button></form>
  );

  if (me.status !== "active" || me.role === "none") {
    return (
      <Shell title={`Hi, ${me.name.split(" ")[0] || "there"}`}>
        <Flash sp={sp} />
        <Card><p>Your account is waiting for approval. You&apos;ll get an email as soon as you&apos;re in.</p></Card>
        {signOut}
      </Shell>
    );
  }
  if (me.role === "owner" && !me.totp_enabled) redirect("/account/security?setup=1");

  const s = await db();
  const mine = await s<MyShift[]>`
    select su.id as signup_id, e.id as event_id, e.title, e.location, portal_job_label(sh.id) as job, sh.starts_at, sh.ends_at, e.min_hours, portal_shift_base_cents(sh.id) as base_cents, portal_shift_bump_cents(sh.id) as bump_cents, portal_shift_title(sh.id) as title_name, portal_shift_role(sh.id) as role_name,
      r.id as req_id, r.kind as req_kind, r.status as req_status
    from portal_signups su join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id
    left join portal_requests r on r.signup_id = su.id and r.status in ('open','accepted')
    where su.user_id = ${me.id} and su.status = 'active' and sh.ends_at > now()
    order by sh.starts_at`;
  const wholeEvents = await s<{ id: string; title: string; starts_on: string; ends_on: string }[]>`
    select e.id, e.title, e.starts_on::text, e.ends_on::text from portal_event_crew c join portal_events e on e.id = c.event_id
    where c.user_id = ${me.id} and e.ends_on >= current_date order by e.starts_on`;
  const events = await s<{ id: string; title: string; location: string; starts_on: string; ends_on: string; signup_mode: string; open_slots: number }[]>`
    select e.id, e.title, e.location, e.starts_on::text, e.ends_on::text, e.signup_mode,
      coalesce((select sum(sh.slots - (select count(*) from portal_signups su where su.shift_id = sh.id and su.status = 'active'))
                from portal_shifts sh where sh.event_id = e.id and sh.starts_at > now()), 0)::int as open_slots
    from portal_events e where e.published_at is not null and e.ends_on >= (now() at time zone 'America/Phoenix')::date
      and portal_sees_event(e.id, ${me.id})
    order by e.starts_on`;
  const swaps = await s<({ id: string; from_name: string; title: string; job: string; starts_at: Date; ends_at: Date; senior_only: boolean; event_id: string } & PayBits)[]>`
    select r.id, u.name as from_name, e.title, e.id as event_id, portal_job_label(sh.id) as job, sh.starts_at, sh.ends_at, not portal_can_take(${me.id}, sh.id) as senior_only, portal_shift_base_cents(sh.id) as base_cents, portal_shift_bump_cents(sh.id) as bump_cents, portal_shift_title(sh.id) as title_name, portal_shift_role(sh.id) as role_name
    from portal_requests r join portal_signups su on su.id = r.signup_id join portal_shifts sh on sh.id = su.shift_id
    join portal_events e on e.id = sh.event_id join portal_users u on u.id = r.from_user
    where r.kind = 'swap' and r.status = 'open' and r.from_user <> ${me.id} and sh.starts_at > now() and e.published_at is not null
      and portal_sees_event(e.id, ${me.id})
    order by sh.starts_at`;
  const qs = me.role === "staff" ? await questionsForUser(me.id) : [];
  const myAns: Record<string, string> = qs.length ? await myAnswers(me.id) : {};
  const unanswered = qs.filter((q) => !myAns[q.id] || (q.kind === "choice" && !q.choices.includes(myAns[q.id])));
  const before = await lastAnswers(me.id, unanswered, myAns);
  // Notices belong to an event, and show to the crew invited to it while it's published and coming up.
  const notices = await s<{ id: string; title: string; body: string; pinned: boolean; created_at: Date; read: boolean; event_title: string }[]>`
    select n.id, n.title, n.body, n.pinned, n.created_at, e.title as event_title,
      exists(select 1 from portal_notice_reads r where r.notice_id = n.id and r.user_id = ${me.id}) as read
    from portal_notices n join portal_events e on e.id = n.event_id
    where not n.archived and e.published_at is not null and e.ends_on >= (now() at time zone 'America/Phoenix')::date
      and portal_sees_event(e.id, ${me.id})
    order by n.pinned desc, n.created_at desc limit 10`;

  // History: each person sees only their own past shifts, tucked away under a collapsed section.
  const past = await s<{ event_id: string; title: string; job: string; starts_at: Date; ends_at: Date }[]>`
    select e.id as event_id, e.title, portal_job_label(sh.id) as job, sh.starts_at, sh.ends_at
    from portal_signups su join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id
    where su.user_id = ${me.id} and su.status = 'active' and sh.ends_at <= now() and sh.ends_at > now() - interval '18 months'
    order by sh.starts_at desc limit 100`;
  const history = new Map<string, { title: string; hours: number; shifts: (typeof past)[number][] }>();
  for (const p of past) {
    const h = history.get(p.event_id) ?? { title: p.title, hours: 0, shifts: [] };
    h.hours += hoursBetween(p.starts_at, p.ends_at);
    h.shifts.push(p);
    history.set(p.event_id, h);
  }

  const next = mine[0];
  // Hours count every shift of an event that hasn't ended, including ones already worked this weekend.
  const eventHours = await s<{ event_id: string; title: string; min_hours: string; hours: string }[]>`
    select e.id as event_id, e.title, e.min_hours,
      sum(extract(epoch from (sh.ends_at - sh.starts_at)) / 3600)::numeric(6,2)::text as hours
    from portal_signups su join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id
    where su.user_id = ${me.id} and su.status = 'active' and e.ends_on >= (now() at time zone 'America/Phoenix')::date
    group by e.id, e.title, e.min_hours`;
  const hoursByEvent = new Map<string, { title: string; hours: number; min: number }>();
  for (const r of eventHours) hoursByEvent.set(r.event_id, { title: r.title, hours: Number(r.hours), min: Number(r.min_hours) });
  const short = [...hoursByEvent.values()].filter((h) => h.min > 0 && h.hours + 0.001 < h.min);
  const visibleSwaps = swaps.filter((w) => !w.senior_only); // senior_only here: their title can't take it
  // Taking a swap signs someone up for that event, so its questions they haven't answered are asked right there.
  const swapAsk = new Map<string, Question[]>();
  if (visibleSwaps.length) {
    const have = await myAnswers(me.id);
    for (const eid of new Set(visibleSwaps.map((w) => w.event_id))) swapAsk.set(eid, (await eventQuestions(eid)).filter((q) => !have[q.id]));
  }
  const unread = notices.filter((n) => !n.read);

  const settings = (
    <SettingsMenu>
      <Link role="menuitem" href="/account/security" className={menuItemCls}>Account info</Link>
      <form action={logoutAction} role="none">
        <button role="menuitem" className={menuItemCls + " border-t border-white/10"}>Sign out</button>
      </form>
    </SettingsMenu>
  );

  return (
    <Shell title={`Hi, ${me.name.split(" ")[0] || "there"}`} action={settings}>
      <Flash sp={sp} />
      {me.role === "owner" && (
        <Link href="/account/admin" className={btnCls + " w-full"}>Open the admin view</Link>
      )}

      {unanswered.length > 0 && (
        <Card title={unanswered.length > 1 ? "A few questions" : "A quick question"} tone="alert">
          <form action={saveMyAnswersAction} className="space-y-3">
            <input type="hidden" name="return" value="/account" />
            <QuestionFields questions={unanswered} answers={myAns} suggested={before} />
            <p className="text-sm text-gray-400">Only you and Altered Combat see these. You can change them later in Account info.</p>
            <button className={btnCls}>Save</button>
          </form>
        </Card>
      )}

      {(short.length > 0 || unread.length > 0) && (
        <Card title="Needs you" tone="alert">
          {short.map((h) => (
            <p key={h.title}>{h.title}: you have {h.hours.toFixed(1)} of the {h.min} hours each person works. Pick more shifts below.</p>
          ))}
          {unread.length > 0 && <p>{unread.length} new notice{unread.length > 1 ? "s" : ""}, below.</p>}
        </Card>
      )}

      {next && (
        <Card title="Your next shift" tone="ok">
          <p className="text-lg font-semibold">{next.title}</p>
          <p>{next.job}, {fmtRange(next.starts_at, next.ends_at)}</p>
          {next.location && <p className="text-sm text-gray-300">{next.location}</p>}
        </Card>
      )}

      <Card title="Upcoming events">
        {events.length === 0 && <p className="text-gray-400">No events posted right now. You&apos;ll get an email when one is added.</p>}
        {events.map((e) => (
          <Link key={e.id} href={`/account/events/${e.id}`} className="block rounded-lg border border-white/10 p-3 hover:border-[#41C8F5]/60">
            <p className="font-semibold">{e.title}</p>
            <p className="text-sm text-gray-300">{e.starts_on === e.ends_on ? fmtDay(e.starts_on) : `${fmtDay(e.starts_on)} to ${fmtDay(e.ends_on)}`}{e.location ? `, ${e.location}` : ""}</p>
            <p className="text-sm text-[#41C8F5]">
              {e.signup_mode === "event" ? "Sign up for the whole event" : `${e.open_slots} open slot${e.open_slots === 1 ? "" : "s"}`} &rarr;
            </p>
          </Link>
        ))}
      </Card>

      <Card title="My shifts">
        {mine.length === 0 && wholeEvents.length === 0 && <p className="text-gray-400">You aren&apos;t on any shifts yet.</p>}
        {wholeEvents.map((w) => (
          <p key={w.id} className="rounded-lg border border-white/10 p-3">{w.title}: signed up for the whole event</p>
        ))}
        {mine.map((m) => (
          <div key={m.signup_id} className="rounded-lg border border-white/10 p-3">
            <p className="font-semibold">{m.title}: {m.job}</p>
            <p className="text-sm text-gray-300">{fmtRange(m.starts_at, m.ends_at)}</p>
            <PayText p={m} />
            {m.req_id ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Notice kind="info">
                  {m.req_kind === "drop" ? "Drop request waiting for approval." : m.req_status === "accepted" ? "Someone took your shift. Waiting for approval." : "Offered to the crew for a swap."}
                </Notice>
                <form action={cancelRequestAction}>
                  <input type="hidden" name="request" value={m.req_id} />
                  <button className="text-sm text-gray-400 hover:underline">Cancel request</button>
                </form>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                <a href={`/account/shifts/${m.signup_id}/ics`} className={btnGhostCls}>Add to calendar</a>
                <form action={offerSwapAction}>
                  <input type="hidden" name="signup" value={m.signup_id} />
                  <button className={btnGhostCls}>Offer a swap</button>
                </form>
                <form action={dropAction}>
                  <input type="hidden" name="signup" value={m.signup_id} />
                  <button className={btnDangerCls}>Drop</button>
                </form>
              </div>
            )}
          </div>
        ))}
      </Card>

      {visibleSwaps.length > 0 && (
        <Card title="Shifts up for grabs">
          {visibleSwaps.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3">
              <div>
                <p className="font-semibold">{w.title}: {w.job}</p>
                <p className="text-sm text-gray-300">{fmtRange(w.starts_at, w.ends_at)}, from {w.from_name.split(" ")[0]}</p>
                <PayText p={w} />
              </div>
              <form action={acceptSwapAction} className="space-y-2">
                <input type="hidden" name="request" value={w.id} />
                {(swapAsk.get(w.event_id)?.length ?? 0) > 0 && <QuestionFields questions={swapAsk.get(w.event_id)!} answers={{}} />}
                <button className={btnGhostCls}>Take it</button>
              </form>
            </div>
          ))}
        </Card>
      )}

      <Card title="Notices">
        {notices.length === 0 && <p className="text-gray-400">No notices right now.</p>}
        {notices.map((n) => (
          <div key={n.id} className="rounded-lg border border-white/10 p-3">
            <p className="font-semibold">{n.pinned ? "Pinned: " : ""}{n.title}{!n.read && <span className="ml-2 rounded bg-[#D62828] px-1.5 py-0.5 text-xs">New</span>}</p>
            <p className="text-xs text-gray-400">{n.event_title}</p>
            <p className="whitespace-pre-line text-sm text-gray-200">{n.body}</p>
            {!n.read && (
              <form action={readNoticeAction} className="mt-2">
                <input type="hidden" name="notice" value={n.id} />
                <button className="text-sm text-[#41C8F5] hover:underline">Got it</button>
              </form>
            )}
          </div>
        ))}
      </Card>

      {history.size > 0 && (
        <details className="rounded-xl border border-white/10 bg-[#1A2129] p-4 text-[#ECECEC] sm:p-5">
          <summary className="cursor-pointer text-lg font-semibold text-white">History</summary>
          <div className="mt-3 space-y-3">
            {[...history.values()].map((h) => (
              <div key={h.title} className="rounded-lg border border-white/10 p-3">
                <p className="font-semibold">{h.title} <span className="text-sm font-normal text-gray-400">{Math.round(h.hours * 10) / 10} hours</span></p>
                {h.shifts.map((x) => (
                  <p key={x.starts_at.toISOString() + x.job} className="text-sm text-gray-300">{fmtRange(x.starts_at, x.ends_at)}, {x.job}</p>
                ))}
              </div>
            ))}
          </div>
        </details>
      )}

    </Shell>
  );
}
