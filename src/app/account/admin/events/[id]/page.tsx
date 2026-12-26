import { notFound } from "next/navigation";
import { Shell, Card, Flash, btnCls, btnGhostCls, inputCls, labelCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDate, fmtDay, fmtTime, fmtWhen, hoursBetween } from "@/lib/portal/time";
import { audienceCounts } from "@/lib/portal/notify";
import EventFields from "../form";
import QRCode from "qrcode";
import { randomToken } from "@/lib/portal/crypto";
import { siteUrl } from "@/lib/portal/request";
import Link from "next/link";
import { ClipboardList, Megaphone, Pencil, Plus, Trash2, Users } from "lucide-react";
import { shiftView, roleList, titleList, type RoleRow, type TitleRow } from "@/lib/portal/roles";
import { money } from "@/lib/portal/pay";
import { SpotPicker } from "@/lib/portal/spot-picker";
import { DeleteShift } from "@/lib/portal/delete-shift";
import { NavForm } from "@/lib/portal/nav-form";
import { ScrollToAt } from "@/lib/portal/scroll-to";
import { Suspense } from "react";
import { setSpot, undoSpot } from "../../shift-table-actions";

type Ev = { signup_code: string | null; signups_close_on: string | null; id: string; title: string; location: string; starts_on: string; ends_on: string; details: string; signup_mode: string; max_crew: number | null; min_hours: string; drop_cutoff_hours: number; published_at: Date | null; announced_at: Date | null };

export default async function AdminEvent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sp = await searchParams;
  const s = await db();
  const [e] = await s<Ev[]>`select id, title, location, starts_on::text, ends_on::text, signups_close_on::text, signup_code, details, signup_mode, max_crew, min_hours, drop_cutoff_hours, published_at, announced_at from portal_events where id = ${id}`;
  const [counts] = await s<{ crew: number; notices: number; questions: number }[]>`select
    (select count(distinct u.id)::int from portal_users u where u.status = 'active' and u.role = 'staff' and (
      exists (select 1 from portal_signups su join portal_shifts sh on sh.id = su.shift_id where sh.event_id = ${id} and su.user_id = u.id and su.status = 'active')
      or exists (select 1 from portal_event_crew c where c.event_id = ${id} and c.user_id = u.id))) as crew,
    (select count(*)::int from portal_notices where event_id = ${id} and not archived) as notices,
    (select count(*)::int from portal_questions where event_id = ${id} and archived_at is null) as questions`;
  if (!e) notFound();
  const aud = await audienceCounts(id);
  // Each published event gets its own sign-up link and QR code. It skips the per-connection limit,
  // so a whole convention on one Wi-Fi can sign up. Everyone still waits for approval.
  if (e.published_at && !e.signup_code) {
    const [r] = await s<{ signup_code: string }[]>`update portal_events set signup_code = coalesce(signup_code, ${randomToken(9)})
      where id = ${id} returning signup_code`;
    e.signup_code = r.signup_code;
  }
  const joinUrl = e.signup_code ? `${await siteUrl()}/account/sign-up?event=${e.signup_code}` : "";
  const joinQr = joinUrl ? await QRCode.toDataURL(joinUrl, { margin: 1, width: 240 }) : "";
  const shifts = await s<{ id: string; starts_at: Date; ends_at: Date; job: string; slots: number; senior_only: boolean; title: string | null; role_id: string | null; note: string | null }[]>`
    select id, starts_at, ends_at, job, slots, senior_only, title, role_id, note from portal_shifts where event_id = ${id} order by starts_at, job`;
  const storedRoles = await s<RoleRow[]>`select id, name, description, sort, pay_bump_cents from portal_event_roles where event_id = ${id} order by sort, name`;
  const storedTitles = await s<TitleRow[]>`select id, name, sort, pay_cents from portal_event_titles where event_id = ${id} order by sort, name`;
  const signups = await s<{ id: string; shift_id: string; user_id: string; name: string; senior: boolean }[]>`
    select su.id, su.shift_id, su.user_id, u.name, u.senior from portal_signups su join portal_users u on u.id = su.user_id
    join portal_shifts sh on sh.id = su.shift_id where sh.event_id = ${id} and su.status = 'active' order by u.name`;
  const crew = await s<{ id: string; name: string; senior: boolean }[]>`select id, name, senior from portal_users where status = 'active' and role in ('staff','owner') order by name`;
  // Who each shift's title lets take it, from the crew list's title table.
  const canTake = new Set((await s<{ k: string }[]>`select u.id || ':' || sh.id as k from portal_users u join portal_shifts sh on sh.event_id = ${id}
    where u.status = 'active' and u.role in ('staff','owner') and portal_can_take(u.id, sh.id)`).map((r) => r.k));
  const whole = await s<{ user_id: string; name: string }[]>`select c.user_id, u.name from portal_event_crew c join portal_users u on u.id = c.user_id where c.event_id = ${id}`;

  const hours = new Map<string, { name: string; h: number }>();
  for (const su of signups) {
    const sh = shifts.find((x) => x.id === su.shift_id)!;
    const cur = hours.get(su.user_id) ?? { name: su.name, h: 0 };
    cur.h += hoursBetween(sh.starts_at, sh.ends_at);
    hours.set(su.user_id, cur);
  }
  for (const w of whole) if (!hours.has(w.user_id)) hours.set(w.user_id, { name: `${w.name} (whole event)`, h: 0 });
  const min = Number(e.min_hours);

  // Shift table: grouped by day, then time slot. Stored title and role win; otherwise they're read from the job text.
  const draft = !e.published_at;
  const editId = typeof sp.edit === "string" ? sp.edit : "";
  const rolesEdit = sp.roles === "edit";
  const titlesEdit = sp.titles === "edit";
  const adding = sp.add === "1";
  const rowsAll = shifts.map((sh) => ({ sh, v: shiftView(sh, storedRoles), on: signups.filter((x) => x.shift_id === sh.id) }));
  const roles = roleList(shifts, storedRoles);
  const days: { day: string; slots: { key: string; label: string; rows: typeof rowsAll }[] }[] = [];
  for (const r of rowsAll) {
    const day = fmtDate(r.sh.starts_at);
    let d = days.find((x) => x.day === day);
    if (!d) days.push((d = { day, slots: [] }));
    const key = `${new Date(r.sh.starts_at).toISOString()}-${new Date(r.sh.ends_at).toISOString()}`;
    let t = d.slots.find((x) => x.key === key);
    if (!t) d.slots.push((t = { key, label: `${fmtTime(r.sh.starts_at)} to ${fmtTime(r.sh.ends_at)}`, rows: [] }));
    t.rows.push(r);
  }
  for (const d of days) for (const t of d.slots) t.rows.sort((a, b) => a.v.sort - b.v.sort || a.v.role.localeCompare(b.v.role));
  const eventDays: string[] = [];
  for (let d = new Date(e.starts_on + "T12:00:00Z"); d.toISOString().slice(0, 10) <= e.ends_on; d = new Date(d.getTime() + 86400_000)) eventDays.push(d.toISOString().slice(0, 10));
  const totalSlots = shifts.reduce((a, x) => a + x.slots, 0);
  const titles = titleList(shifts, storedRoles, storedTitles);

  type Row = (typeof rowsAll)[number];
  const personCell = (r: Row) => {
    const opts = crew.filter((c) => canTake.has(`${c.id}:${r.sh.id}`));
    const spots = Array.from({ length: Math.max(r.sh.slots, r.on.length) }, (_, i) => r.on[i] ?? null);
    return (
      <div className="space-y-1">
        {spots.map((x, i) => (
          <SpotPicker key={`spot-${i}`} event={id} shift={r.sh.id} options={opts} setSpot={setSpot} undoSpot={undoSpot}
            label={`${r.v.role}, ${fmtDate(r.sh.starts_at)} ${fmtTime(r.sh.starts_at)}${spots.length > 1 ? `, spot ${i + 1}` : ""}`}
            person={x ? { signupId: x.id, userId: x.user_id, name: x.name } : null} />
        ))}
      </div>
    );
  };
  const tools = (r: Row) => (
    <div className="flex items-start justify-end">
      {(
        <a href={`/account/admin/events/${id}?edit=${r.sh.id}&at=shift-${r.sh.id}`} aria-label={`Edit shift: ${r.v.role}, ${fmtDate(r.sh.starts_at)} ${fmtTime(r.sh.starts_at)}`} title="Edit shift"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-white/10 hover:text-[#41C8F5]">
          <Pencil aria-hidden="true" className="h-4 w-4" />
        </a>
      )}
      <DeleteShift event={id} shift={r.sh.id} filled={r.on.length > 0} />
    </div>
  );
  const hhmm = (d: Date) => new Date(d).toLocaleTimeString("en-GB", { timeZone: "America/Phoenix", hour: "2-digit", minute: "2-digit", hour12: false });
  const ymd = (d: Date) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const shiftForm = (r: Row | null) => (
    <NavForm run={r ? "saveShiftAction" : "addShiftAction"} className="grid gap-3 sm:grid-cols-6">
      <input type="hidden" name="event" value={id} />
      {r && <input type="hidden" name="shift" value={r.sh.id} />}
      <label className="block sm:col-span-2"><span className={labelCls}>Day</span>
        <select name="day" defaultValue={r ? ymd(r.sh.starts_at) : eventDays[0]} className={inputCls + " py-2 text-sm"}>
          {eventDays.map((d) => <option key={d} value={d}>{fmtDay(d)}</option>)}
        </select></label>
      <label className="block sm:col-span-2"><span className={labelCls}>Start</span>
        <input type="time" name="start" required defaultValue={r ? hhmm(r.sh.starts_at) : ""} className={inputCls + " py-2 text-sm"} /></label>
      <label className="block sm:col-span-2"><span className={labelCls}>End</span>
        <input type="time" name="end" required defaultValue={r ? hhmm(r.sh.ends_at) : ""} className={inputCls + " py-2 text-sm"} /></label>
      <label className="block sm:col-span-3"><span className={labelCls}>Title</span>
        <select name="title" required defaultValue={r ? r.v.title : (titles.find((t) => t.name === "Event Host") ?? titles[0])?.name} className={inputCls + " py-2 text-sm"}>
          {titles.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
        </select></label>
      <label className="block sm:col-span-3"><span className={labelCls}>Role</span>
        <select name="role" required defaultValue={r ? r.v.role : ""} className={inputCls + " py-2 text-sm"}>
          {!r && <option value="" disabled>{roles.length ? "Pick a role" : "Add a role under Roles first"}</option>}
          {roles.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
        </select></label>
      <p className="rounded-lg border border-white/10 p-3 text-sm text-gray-300 sm:col-span-6">
        <span className="font-semibold text-[#ECECEC]">The title sets who can take it.</span>{" "}
        Only crew whose title can take this title&apos;s shifts can sign up for it. Set that in the title table on the{" "}
        <Link href="/account/admin/people#titles" className="text-[#41C8F5] underline">crew list</Link>. Pay follows the shift&apos;s title.
      </p>
      <label className="block sm:col-span-4"><span className={labelCls}>Note (optional)</span>
        <input name="note" maxLength={80} defaultValue={r ? r.v.note : ""} placeholder="Teardown from 5 PM" className={inputCls + " py-2 text-sm"} /></label>
      {!r && (
        <label className="block sm:col-span-2"><span className={labelCls}>Spots</span>
          <input type="number" name="slots" min={1} max={50} defaultValue={1} className={inputCls + " py-2 text-sm"} /></label>
      )}
      <div className="flex items-center gap-3 sm:col-span-6">
        <button className={btnCls + " px-4 py-2 text-sm"}>{r ? "Save shift" : "Add shift"}</button>
        <a href={`/account/admin/events/${id}${r ? `?at=shift-${r.sh.id}` : ""}`} className="text-sm text-gray-300 hover:underline">Cancel</a>
      </div>
    </NavForm>
  );

  return (
    <Shell title={e.title} back={{ href: "/account/admin/events", label: "Events" }}>
      <Flash sp={sp} />
      <Suspense fallback={null}><ScrollToAt /></Suspense>
      <Card title="Status" tone={e.published_at ? "ok" : undefined}>
        <p>{e.published_at
          ? `Published. ${aud.now} ${aud.now === 1 ? "crew member sees" : "crew members see"} it${aud.opens && aud.later ? `, and the other ${aud.later} see it ${fmtWhen(aud.opens)}` : ""}.`
          : `Draft. Crew can't see it yet. When you publish, ${aud.opens && aud.later ? `${aud.now} ${aud.now === 1 ? "person" : "people"} with the head start see it first, and the other ${aud.later} see it ${fmtWhen(aud.opens)}` : `all ${aud.now} active crew ${aud.now === 1 ? "member sees" : "members see"} it`}.`}</p>
        <p className="text-sm text-gray-300">{signups.length} of {totalSlots} slots filled. Crew: {hours.size}{e.max_crew ? ` of ${e.max_crew}` : ""}.</p>
        <div className="flex flex-wrap gap-2">
          {!e.published_at ? (
            <NavForm run="publishAction" className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="event" value={id} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="announce" defaultChecked className="h-5 w-5" />
                {aud.opens && aud.later ? `Email the ${aud.now} with the head start now, and the other ${aud.later} on the day it opens` : `Email all ${aud.now} active crew that it's open`}</label>
              <button className={btnCls}>Publish</button>
            </NavForm>
          ) : (
            <NavForm run="publishAction">
              <input type="hidden" name="event" value={id} /><input type="hidden" name="publish" value="no" />
              <button className={btnGhostCls}>Hide from staff</button>
            </NavForm>
          )}
          <Link href={`/account/admin/events/${id}/preview`} className={btnGhostCls}>Preview as crew</Link>
          {e.published_at && <Link href={`/account/admin/events/${id}/chase`} className={btnGhostCls}>Fill open spots</Link>}
          <Link href={`/account/admin/events/${id}/check-in`} className={btnGhostCls}>Check-in sheet</Link>
          <a href={`/account/admin/events/${id}/csv`} className={btnGhostCls}>Download roster (CSV)</a>
          <a href={`/account/admin/events/${id}/export`} className={btnGhostCls}>Download event file</a>
        </div>
      </Card>

      <nav aria-label="This event" className="grid gap-2 sm:grid-cols-3">
        <a href={`/account/admin/events/${id}/people`} className={btnGhostCls + " justify-between gap-2"}><span className="inline-flex items-center gap-2"><Users aria-hidden="true" className="h-4 w-4" /> People</span><span className="text-sm text-gray-400">{counts.crew} signed up</span></a>
        <a href={`/account/admin/events/${id}/notices`} className={btnGhostCls + " justify-between gap-2"}><span className="inline-flex items-center gap-2"><Megaphone aria-hidden="true" className="h-4 w-4" /> Notices</span><span className="text-sm text-gray-400">{counts.notices}</span></a>
        <a href={`/account/admin/events/${id}/questions`} className={btnGhostCls + " justify-between gap-2"}><span className="inline-flex items-center gap-2"><ClipboardList aria-hidden="true" className="h-4 w-4" /> Crew questions</span><span className="text-sm text-gray-400">{counts.questions}</span></a>
      </nav>

      {joinUrl && (
        <Card title="Sign-up link for new crew">
          <p className="text-sm text-gray-300">Share this link or QR code with people who don&apos;t have an account yet. They still wait for your approval.</p>
          <input readOnly className={inputCls + " font-mono text-xs"} value={joinUrl} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={joinQr} alt="QR code for this event's sign-up link" className="h-48 w-48 rounded bg-white p-2" />
        </Card>
      )}

      <Card title="Crew hours">
        {hours.size === 0 && <p className="text-gray-400">Nobody signed up yet.</p>}
        {[...hours.values()].sort((a, b) => a.name.localeCompare(b.name)).map((p) => (
          <p key={p.name} className={min > 0 && p.h + 0.001 < min ? "text-[#ff8080]" : ""}>
            {p.name}: {p.h.toFixed(1)} h{min > 0 && p.h + 0.001 < min ? ` (under ${min})` : ""}
          </p>
        ))}
      </Card>

      <Card title="Titles">
        <div id="titles" className="scroll-mt-28 space-y-2 text-sm">
          {!titlesEdit ? (
            <div className="flex items-start gap-2">
              <ul className="min-w-0 flex-1 space-y-1">
                {titles.map((t) => (
                  <li key={t.name}><span className="font-semibold text-white">{t.name}:</span> <span className={t.pay == null ? "text-gray-400" : "text-gray-300"}>{t.pay == null ? "no pay rate yet" : `${money(t.pay)} an hour`}</span></li>
                ))}
              </ul>
              <a href={`/account/admin/events/${id}?titles=edit&at=titles`} className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[#41C8F5] hover:bg-white/10">
                <Pencil aria-hidden="true" className="h-4 w-4" /> Edit titles and pay
              </a>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-gray-300">Pay is per hour, and crew see it on their shifts. Leave it empty to show no pay. {draft ? "A new name shows on every shift with that title." : "Names can be changed while an event is a draft."} Who can take each title&apos;s shifts is set in the title table on the crew list. A new title starts with only its own crew.</p>
              {titles.map((t) => (
                <div key={t.name} className="flex flex-wrap items-end gap-2 border-b border-white/10 pb-3">
                  <NavForm run="saveTitleAction" className="flex min-w-0 flex-1 flex-wrap items-end gap-2">
                    <input type="hidden" name="event" value={id} /><input type="hidden" name="was" value={t.name} />
                    <label className="block min-w-0 flex-1 basis-40"><span className={labelCls}>Title</span>
                      <input name="name" required maxLength={60} defaultValue={t.name} readOnly={!draft} className={inputCls + " py-2 text-sm" + (draft ? "" : " opacity-70")} /></label>
                    <label className="block w-32"><span className={labelCls}>Pay per hour</span>
                      <span className="relative block"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                      <input name="pay" inputMode="decimal" maxLength={8} defaultValue={t.pay == null ? "" : (t.pay / 100).toFixed(2)} placeholder="0.00" className={inputCls + " py-2 pl-6 text-sm"} /></span></label>
                    <button className={btnGhostCls + " px-3 py-2 text-sm"}>Save</button>
                  </NavForm>
                  {draft && (
                    <NavForm run="deleteTitleAction">
                      <input type="hidden" name="event" value={id} /><input type="hidden" name="was" value={t.name} />
                      <button aria-label={`Delete title ${t.name}`} title="Delete title" className="flex h-9 w-9 items-center justify-center rounded-md text-gray-400 hover:bg-white/10 hover:text-[#ff8080]"><Trash2 aria-hidden="true" className="h-4 w-4" /></button>
                    </NavForm>
                  )}
                </div>
              ))}
              <NavForm run="addTitleAction" className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="event" value={id} />
                <label className="block min-w-0 flex-1 basis-40"><span className={labelCls}>New title</span>
                  <input name="name" required maxLength={60} placeholder="Lead" className={inputCls + " py-2 text-sm"} /></label>
                <label className="block w-32"><span className={labelCls}>Pay per hour</span>
                  <span className="relative block"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                  <input name="pay" inputMode="decimal" maxLength={8} placeholder="0.00" className={inputCls + " py-2 pl-6 text-sm"} /></span></label>
                <button className={btnGhostCls + " px-3 py-2 text-sm"}>Add title</button>
              </NavForm>
              <a href={`/account/admin/events/${id}?at=titles`} className="inline-block text-[#41C8F5] hover:underline">Done</a>
            </div>
          )}
        </div>
      </Card>

      <Card title="Roles">
        <div id="roles" className="scroll-mt-28 space-y-2 text-sm">
          {!rolesEdit ? (
            <div className="flex items-start gap-2">
              {roles.length === 0 ? <p className="min-w-0 flex-1 text-gray-400">No roles yet. Add them with Edit roles.</p> : (
                <dl className="min-w-0 flex-1 space-y-1">
                  {roles.map((r) => (
                    <div key={r.name}>
                      <dt className="inline font-semibold text-white">{r.name}{r.description ? ":" : ""}</dt> <dd className="inline text-gray-300">{r.description}</dd>
                      {r.bump != null && r.bump > 0 && <dd className="inline text-[#41C8F5]"> (+{money(r.bump)} an hour)</dd>}
                    </div>
                  ))}
                </dl>
              )}
              <a href={`/account/admin/events/${id}?roles=edit&at=roles`} className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[#41C8F5] hover:bg-white/10">
                <Pencil aria-hidden="true" className="h-4 w-4" /> Edit roles
              </a>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-gray-300">Extra pay is added per hour to the title&apos;s pay, for heavier roles. Leave it empty for none. {draft ? "A new name shows on every shift with that role." : "Names and descriptions can be changed while an event is a draft."}</p>
              {roles.map((r) => (
                <div key={r.name} className="flex flex-wrap items-end gap-2 border-b border-white/10 pb-3">
                  <NavForm run="saveRoleAction" className="flex min-w-0 flex-1 flex-wrap items-end gap-2">
                    <input type="hidden" name="event" value={id} /><input type="hidden" name="was" value={r.name} />
                    <label className="block w-full sm:w-40"><span className={labelCls}>Role</span>
                      <input name="name" required maxLength={60} defaultValue={r.name} readOnly={!draft} className={inputCls + " py-2 text-sm" + (draft ? "" : " opacity-70")} /></label>
                    <label className="block min-w-0 flex-1 basis-48"><span className={labelCls}>What they do</span>
                      <input name="description" maxLength={200} defaultValue={r.description} readOnly={!draft} className={inputCls + " py-2 text-sm" + (draft ? "" : " opacity-70")} /></label>
                    <label className="block w-32"><span className={labelCls}>Extra per hour</span>
                      <span className="relative block"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                      <input name="bump" inputMode="decimal" maxLength={8} defaultValue={r.bump == null ? "" : (r.bump / 100).toFixed(2)} placeholder="0.00" className={inputCls + " py-2 pl-6 text-sm"} /></span></label>
                    <button className={btnGhostCls + " px-3 py-2 text-sm"}>Save</button>
                  </NavForm>
                  {draft && (
                    <NavForm run="deleteRoleAction">
                      <input type="hidden" name="event" value={id} /><input type="hidden" name="was" value={r.name} />
                      <button aria-label={`Delete role ${r.name}`} title="Delete role" className="flex h-9 w-9 items-center justify-center rounded-md text-gray-400 hover:bg-white/10 hover:text-[#ff8080]"><Trash2 aria-hidden="true" className="h-4 w-4" /></button>
                    </NavForm>
                  )}
                </div>
              ))}
              <NavForm run="addRoleAction" className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="event" value={id} />
                <label className="block w-full sm:w-40"><span className={labelCls}>New role</span>
                  <input name="name" required maxLength={60} className={inputCls + " py-2 text-sm"} /></label>
                <label className="block min-w-0 flex-1 basis-48"><span className={labelCls}>What they do</span>
                  <input name="description" maxLength={200} className={inputCls + " py-2 text-sm"} /></label>
                <label className="block w-32"><span className={labelCls}>Extra per hour</span>
                  <span className="relative block"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                  <input name="bump" inputMode="decimal" maxLength={8} placeholder="0.00" className={inputCls + " py-2 pl-6 text-sm"} /></span></label>
                <button className={btnGhostCls + " px-3 py-2 text-sm"}>Add role</button>
              </NavForm>
              <a href={`/account/admin/events/${id}?at=roles`} className="inline-block text-[#41C8F5] hover:underline">Done</a>
            </div>
          )}
        </div>
      </Card>

      <Card title="Shifts">
        {shifts.length === 0 && <p className="text-gray-400">No shifts yet. Add one below.</p>}
        {!draft && shifts.length > 0 && <p className="text-xs text-gray-400">This event is published. If you change a shift&apos;s day or time, everyone on it gets an email with the new time.</p>}
        {days.length > 0 && (
          <>
            {/* Desktop and tablet: one table, Date and Time cells span their shifts */}
            <table className="hidden w-full table-fixed border-collapse text-sm sm:table">
              <thead>
                <tr className="bg-[#0C7499]/40 text-left text-xs uppercase tracking-wide text-white">
                  <th className="w-24 px-2 py-2 font-semibold">Date</th>
                  <th className="w-28 px-2 py-2 font-semibold">Time</th>
                  <th className="w-32 px-2 py-2 font-semibold">Title</th>
                  <th className="w-36 px-2 py-2 font-semibold">Role</th>
                  <th className="px-2 py-2 font-semibold">Person</th>
                  <th className="w-[84px] px-1 py-2"><span className="sr-only">Edit or delete</span></th>
                </tr>
              </thead>
              <tbody>
                {days.flatMap((d) => {
                  const dayRows = d.slots.reduce((n, t) => n + t.rows.length, 0);
                  return d.slots.flatMap((t, ti) =>
                    t.rows.map((r, i) => (
                      <tr key={r.sh.id} id={`shift-${r.sh.id}`} className={`scroll-mt-28 align-top ${i === 0 ? "border-t border-white/15" : ""}`}>
                        {ti === 0 && i === 0 && <th rowSpan={dayRows} className="border-r border-white/10 px-2 py-1.5 text-left font-semibold text-white">{d.day}</th>}
                        {i === 0 && <th rowSpan={t.rows.length} className="border-r border-white/10 px-2 py-1.5 text-left font-semibold text-[#41C8F5]">{t.label}</th>}
                        {editId === r.sh.id ? (
                          <td colSpan={4} className="bg-white/5 p-3">{shiftForm(r)}</td>
                        ) : (
                          <>
                            <td className="px-2 py-1.5 text-gray-300">{r.v.title}</td>
                            <td className="px-2 py-1.5">{r.v.role}{r.v.note && <span className="block text-xs text-gray-400">{r.v.note}</span>}</td>
                            <td className="px-2 py-1">{personCell(r)}</td>
                            <td className="px-1 py-1">{tools(r)}</td>
                          </>
                        )}
                      </tr>
                    )),
                  );
                })}
              </tbody>
            </table>
            {/* Phone: date and time as bands, then Role and Title beside Person */}
            <div className="space-y-3 sm:hidden">
              {days.map((d) => (
                <table key={d.day} className="w-full table-fixed border-collapse text-sm">
                  <caption className="bg-[#0C7499]/40 px-2 py-1.5 text-left font-semibold text-white">{d.day}</caption>
                  <colgroup><col className="w-[30%]" /><col /><col className="w-[72px]" /></colgroup>
                  {d.slots.map((t) => (
                    <tbody key={t.key}>
                      <tr><th colSpan={3} className="bg-white/5 px-2 py-1 text-left text-xs font-semibold text-[#41C8F5]">{t.label}</th></tr>
                      {t.rows.map((r) => editId === r.sh.id ? (
                        <tr key={r.sh.id} id={`m-shift-${r.sh.id}`}><td colSpan={3} className="bg-white/5 p-3">{shiftForm(r)}</td></tr>
                      ) : (
                        <tr key={r.sh.id} className="border-t border-white/10 align-top">
                          <td className="w-[30%] py-1.5 pl-2 pr-1">
                            <span className="block font-medium">{r.v.role}</span>
                            <span className="block text-xs text-gray-400">{r.v.title}</span>
                            {r.v.note && <span className="block text-xs text-gray-400">{r.v.note}</span>}
                          </td>
                          <td className="px-1 py-1">{personCell(r)}</td>
                          <td className="w-[72px] px-0 py-1">{tools(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              ))}
            </div>
          </>
        )}
        <div id="add-shift" className="scroll-mt-28 border-t border-white/10 pt-3">
          {adding ? (
            <div className="space-y-3">
              <h3 className="font-semibold text-white">Add shift</h3>
              {shiftForm(null)}
              <details className="text-sm">
                <summary className="cursor-pointer text-[#41C8F5]">Paste several shifts at once</summary>
                <NavForm run="addShiftsAction" className="mt-2 space-y-2">
                  <input type="hidden" name="event" value={id} />
                  <label className="block">
                    <span className={labelCls}>One shift per line: date, start, end, job, spots, and senior (optional) for a Senior Event Host shift. Times are Arizona time.</span>
                    <textarea name="lines" rows={5} className={inputCls + " font-mono text-sm"} placeholder={"2027-01-15, 09:00, 15:00, Arena marshal, 2\n2027-01-15, 09:00, 21:00, Floater, 1, senior"} />
                  </label>
                  <button className={btnGhostCls + " px-3 py-2 text-sm"}>Add these shifts</button>
                </NavForm>
              </details>
            </div>
          ) : (
            <a href={`/account/admin/events/${id}?add=1&at=add-shift`} className={btnCls + " gap-2 px-4 py-2 text-sm"}>
              <Plus aria-hidden="true" className="h-4 w-4" /> Add shift
            </a>
          )}
        </div>
      </Card>

      <Card title="Event details">
        <NavForm run="updateEventAction" className="space-y-3">
          <input type="hidden" name="event" value={id} />
          <EventFields e={e} />
          <button className={btnGhostCls}>Save details</button>
        </NavForm>
      </Card>
    </Shell>
  );
}
