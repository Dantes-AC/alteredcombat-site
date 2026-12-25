import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import Link from "next/link";
import { Shell, Card, Field, Flash, btnCls, inputCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDate } from "@/lib/portal/time";
import { inviteAction, addCrewToEventAction, removeCrewFromEventAction, cancelInviteAction } from "../../../actions";

const UUID = /^[0-9a-f-]{36}$/;
type Row = { id: string; name: string; senior: boolean; hours: string | null; whole: boolean; emailed_at: Date | null };

/** Who works this event: invite people from the crew list, or invite someone new by email. */
export default async function EventPeople({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const link = (await cookies()).get("ac_invite_link")?.value;
  const s = await db();
  const [ev] = await s<{ title: string; published: boolean }[]>`select title, published_at is not null as published from portal_events where id = ${id}`;
  if (!ev) notFound();
  const crew = await s<Row[]>`
    select u.id, u.name, u.senior, i.emailed_at,
      (select sum(extract(epoch from (sh.ends_at - sh.starts_at)) / 3600) from portal_signups su join portal_shifts sh on sh.id = su.shift_id
        where sh.event_id = ${id} and su.user_id = u.id and su.status = 'active') as hours,
      exists(select 1 from portal_event_crew c where c.event_id = ${id} and c.user_id = u.id) as whole
    from portal_event_invites i join portal_users u on u.id = i.user_id
    where i.event_id = ${id} and u.status = 'active' and u.role = 'staff' order by u.name`;
  const others = await s<{ id: string; name: string; senior: boolean }[]>`
    select u.id, u.name, u.senior from portal_users u where u.status = 'active' and u.role = 'staff'
      and not exists (select 1 from portal_event_invites i where i.event_id = ${id} and i.user_id = u.id) order by u.name`;
  const invites = await s<{ token_hash: string; email: string; senior: boolean; expires_at: Date }[]>`
    select token_hash, email, senior, expires_at from portal_tokens where kind = 'invite' and event_id = ${id} and used_at is null and expires_at > now() order by created_at desc`;
  const waiting = await s<{ n: number }[]>`select count(*)::int as n from portal_users where status = 'pending' and signup_event_id = ${id}`;

  return (
    <Shell title="People and invites" back={{ href: `/account/admin/events/${id}`, label: ev.title }}>
      <Flash sp={sp} />
      {link && (
        <Card tone="ok" title="Invite link">
          <p className="text-sm">Send this to the person. It works once, for 7 days.</p>
          <input readOnly className={inputCls + " font-mono text-xs"} value={link} />
        </Card>
      )}
      <p className="text-sm text-gray-300">Only the people on this list see {ev.title}, its shifts, notices, and questions.{ev.published ? "" : " Nobody is emailed until you publish, and then everyone here gets the invite email."}</p>

      {waiting[0].n > 0 && (
        <Card tone="alert"><p>{waiting[0].n} {waiting[0].n === 1 ? "person" : "people"} signed up through this event&apos;s link and {waiting[0].n === 1 ? "is" : "are"} waiting. <Link href="/account/admin/people" className="text-[#41C8F5] underline">Approve them in the crew list</Link>, and they join this event.</p></Card>
      )}

      <Card title={`On this event (${crew.length})`}>
        {crew.length === 0 && <p className="text-gray-400">Nobody yet.</p>}
        <ul className="divide-y divide-white/10">
          {crew.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><span className="font-medium">{c.name}</span>{c.senior && <span className="ml-2 rounded bg-[#0C7499] px-1.5 py-0.5 text-xs">Senior</span>}
                <span className="block text-sm text-gray-400">{c.whole ? "Whole event" : Number(c.hours || 0) > 0 ? `${Number(c.hours).toFixed(1)} h signed up` : "No shifts yet"}{ev.published ? (c.emailed_at ? ", invite emailed" : ", not emailed") : ""}</span></span>
              {!c.whole && Number(c.hours || 0) === 0 && (
                <form action={removeCrewFromEventAction}><input type="hidden" name="event" value={id} /><input type="hidden" name="user" value={c.id} />
                  <button className="text-sm text-gray-400 hover:underline">Take off this event</button></form>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Invite from your crew">
        {others.length === 0 ? <p className="text-gray-400">Everyone on your crew list is already on this event.</p> : (
          <form action={addCrewToEventAction} className="space-y-3">
            <input type="hidden" name="event" value={id} />
            <div className="grid gap-1 sm:grid-cols-2">
              {others.map((o) => (
                <label key={o.id} className="flex min-h-11 items-center gap-2 rounded-lg px-2 hover:bg-white/5">
                  <input type="checkbox" name="user" value={o.id} className="h-5 w-5 accent-[#41C8F5]" /> {o.name}{o.senior ? " (senior)" : ""}
                </label>
              ))}
            </div>
            {ev.published && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="email" defaultChecked className="h-5 w-5" /> Email them the invite now</label>}
            <button className={btnCls}>Add to this event</button>
          </form>
        )}
      </Card>

      <Card title="Invite someone new">
        <form action={inviteAction} className="space-y-3">
          <input type="hidden" name="event" value={id} />
          <Field label="Their name" name="name" autoComplete="off" />
          <Field label="Their email" name="email" type="email" required autoComplete="off" />
          <label className="flex items-center gap-2"><input type="checkbox" name="senior" className="h-5 w-5" /> <span>Senior crew (can take floater and other senior slots)</span></label>
          <p className="text-sm text-gray-400">They get an email to set up an account. They join your crew list with the Staff role, and this event.</p>
          <button className={btnCls}>Send invite</button>
        </form>
        {invites.length > 0 && (
          <div className="space-y-1 border-t border-white/10 pt-3">
            <p className="text-sm font-semibold">Waiting to be accepted</p>
            {invites.map((i) => (
              <div key={i.token_hash} className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">{i.email}{i.senior ? " (senior)" : ""}, works until {fmtDate(i.expires_at)}</p>
                <form action={cancelInviteAction}><input type="hidden" name="token" value={i.token_hash} /><button className="text-sm text-gray-400 hover:underline">Cancel</button></form>
              </div>
            ))}
          </div>
        )}
      </Card>
      <p className="text-sm text-gray-400">Approvals, senior crew, and turning accounts off are in the <Link href="/account/admin/people" className="text-[#41C8F5] underline">crew list</Link>, since they go with the person, not the event.</p>
    </Shell>
  );
}
