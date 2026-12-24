import { notFound } from "next/navigation";
import { Shell, Card, Flash, btnCls, btnGhostCls, inputCls, labelCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDate, fmtTime, hoursBetween } from "@/lib/portal/time";
import { updateEventAction, addShiftsAction, deleteShiftAction, removeFromShiftAction, publishAction, assignAction } from "../../actions";
import EventFields from "../form";
import QRCode from "qrcode";
import { randomToken } from "@/lib/portal/crypto";
import { siteUrl } from "@/lib/portal/request";
import { jobParts } from "@/lib/portal/job";

type Ev = { signup_code: string | null; signups_close_on: string | null; id: string; title: string; location: string; starts_on: string; ends_on: string; details: string; signup_mode: string; max_crew: number | null; min_hours: string; drop_cutoff_hours: number; published_at: Date | null; announced_at: Date | null };

export default async function AdminEvent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sp = await searchParams;
  const s = await db();
  const [e] = await s<Ev[]>`select id, title, location, starts_on::text, ends_on::text, signups_close_on::text, signup_code, details, signup_mode, max_crew, min_hours, drop_cutoff_hours, published_at, announced_at from portal_events where id = ${id}`;
  if (!e) notFound();
  // Each published event gets its own sign-up link and QR code. It skips the per-connection limit,
  // so a whole convention on one Wi-Fi can sign up. Everyone still waits for approval.
  if (e.published_at && !e.signup_code) {
    const [r] = await s<{ signup_code: string }[]>`update portal_events set signup_code = coalesce(signup_code, ${randomToken(9)})
      where id = ${id} returning signup_code`;
    e.signup_code = r.signup_code;
  }
  const joinUrl = e.signup_code ? `${await siteUrl()}/account/sign-up?event=${e.signup_code}` : "";
  const joinQr = joinUrl ? await QRCode.toDataURL(joinUrl, { margin: 1, width: 240 }) : "";
  const shifts = await s<{ id: string; starts_at: Date; ends_at: Date; job: string; slots: number; senior_only: boolean }[]>`
    select id, starts_at, ends_at, job, slots, senior_only from portal_shifts where event_id = ${id} order by starts_at, job`;
  const signups = await s<{ id: string; shift_id: string; user_id: string; name: string; senior: boolean }[]>`
    select su.id, su.shift_id, su.user_id, u.name, u.senior from portal_signups su join portal_users u on u.id = su.user_id
    join portal_shifts sh on sh.id = su.shift_id where sh.event_id = ${id} and su.status = 'active' order by u.name`;
  const crew = await s<{ id: string; name: string; senior: boolean }[]>`select id, name, senior from portal_users where status = 'active' and role in ('staff','owner') order by name`;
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

  // Shift table: grouped by day, then time slot. Title and Role are read from each shift's job text.
  const roleOrder = ["Floater", "Gear and referee", "Gear and line", "Sign-in"];
  const rowsAll = shifts.map((sh) => ({ sh, parts: jobParts(sh.job, sh.senior_only), on: signups.filter((x) => x.shift_id === sh.id) }));
  const roles: { role: string; description: string }[] = [];
  for (const r of rowsAll) if (r.parts.description && !roles.some((x) => x.role === r.parts.role)) roles.push({ role: r.parts.role, description: r.parts.description });
  roles.sort((a, b) => (roleOrder.indexOf(a.role) + 1 || 99) - (roleOrder.indexOf(b.role) + 1 || 99));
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
  for (const d of days) for (const t of d.slots) t.rows.sort((a, b) => (roleOrder.indexOf(a.parts.role) + 1 || 99) - (roleOrder.indexOf(b.parts.role) + 1 || 99));
  const totalSlots = shifts.reduce((a, x) => a + x.slots, 0);

  type Row = (typeof rowsAll)[number];
  function PersonCell({ r }: { r: Row }) {
    const open = r.sh.slots - r.on.length;
    return (
      <>
        {r.on.map((x) => (
          <form key={x.id} action={removeFromShiftAction} className="flex flex-wrap items-center gap-x-2">
            <input type="hidden" name="event" value={id} /><input type="hidden" name="signup" value={x.id} />
            <span>{x.name}</span><button className="text-xs text-gray-400 hover:underline" aria-label={`Remove ${x.name}`}>remove</button>
          </form>
        ))}
        {open > 0 && (
          <form action={assignAction} className="mt-1 space-y-1">
            <input type="hidden" name="event" value={id} /><input type="hidden" name="shift" value={r.sh.id} />
            <span className="block text-xs font-semibold text-[#ff8080]">{open === 1 ? "Open" : `${open} open`}</span>
            <select name="user" required className={inputCls + " py-1.5 text-sm"} defaultValue="" aria-label="Add someone">
              <option value="" disabled>Add someone</option>
              {crew.filter((c) => !r.sh.senior_only || c.senior).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className="text-sm text-[#41C8F5] hover:underline">Add</button>
          </form>
        )}
        {r.on.length === 0 && (
          <form action={deleteShiftAction}>
            <input type="hidden" name="event" value={id} /><input type="hidden" name="shift" value={r.sh.id} />
            <button className="text-xs text-gray-500 hover:underline">Delete shift</button>
          </form>
        )}
      </>
    );
  }

  return (
    <Shell title={e.title} back={{ href: "/account/admin/events", label: "Events" }}>
      <Flash sp={sp} />
      <Card title="Status" tone={e.published_at ? "ok" : undefined}>
        <p>{e.published_at ? `Published${e.announced_at ? ", and staff were emailed" : ""}.` : "Draft. Staff can't see it yet."}</p>
        <p className="text-sm text-gray-300">{signups.length} of {totalSlots} slots filled. Crew: {hours.size}{e.max_crew ? ` of ${e.max_crew}` : ""}.</p>
        <div className="flex flex-wrap gap-2">
          {!e.published_at ? (
            <form action={publishAction} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="event" value={id} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="announce" defaultChecked className="h-5 w-5" /> Email all staff &quot;New event added&quot;</label>
              <button className={btnCls}>Publish</button>
            </form>
          ) : (
            <form action={publishAction}>
              <input type="hidden" name="event" value={id} /><input type="hidden" name="publish" value="no" />
              <button className={btnGhostCls}>Hide from staff</button>
            </form>
          )}
          <a href={`/account/admin/events/${id}/csv`} className={btnGhostCls}>Download roster (CSV)</a>
        </div>
      </Card>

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

      <Card title="Shifts">
        {shifts.length === 0 && <p className="text-gray-400">No shifts yet. Add them below.</p>}
        {roles.length > 0 && (
          <dl className="space-y-1 rounded-lg border border-white/10 bg-[#0B0F14] p-3 text-sm">
            {roles.map((r) => (
              <div key={r.role}><dt className="inline font-semibold text-white">{r.role}:</dt> <dd className="inline text-gray-300">{r.description}</dd></div>
            ))}
          </dl>
        )}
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
                </tr>
              </thead>
              <tbody>
                {days.flatMap((d) => {
                  const dayRows = d.slots.reduce((n, t) => n + t.rows.length, 0);
                  return d.slots.flatMap((t, ti) =>
                    t.rows.map((r, i) => (
                      <tr key={r.sh.id} className={`align-top ${i === 0 ? "border-t border-white/15" : ""}`}>
                        {ti === 0 && i === 0 && <th rowSpan={dayRows} className="border-r border-white/10 px-2 py-2 text-left font-semibold text-white">{d.day}</th>}
                        {i === 0 && <th rowSpan={t.rows.length} className="border-r border-white/10 px-2 py-2 text-left font-semibold text-[#41C8F5]">{t.label}</th>}
                        <td className="px-2 py-2 text-gray-300">{r.parts.title}</td>
                        <td className="px-2 py-2">{r.parts.role}{r.parts.note && <span className="block text-xs text-gray-400">{r.parts.note}</span>}</td>
                        <td className="px-2 py-2"><PersonCell r={r} /></td>
                      </tr>
                    )),
                  );
                })}
              </tbody>
            </table>
            {/* Phone: date and time as bands, then Title, Role, Person */}
            <div className="space-y-3 sm:hidden">
              {days.map((d) => (
                <table key={d.day} className="w-full table-fixed border-collapse text-sm">
                  <caption className="bg-[#0C7499]/40 px-2 py-1.5 text-left font-semibold text-white">{d.day}</caption>
                  {d.slots.map((t) => (
                    <tbody key={t.key}>
                      <tr><th colSpan={2} className="bg-white/5 px-2 py-1 text-left text-xs font-semibold text-[#41C8F5]">{t.label}</th></tr>
                      {t.rows.map((r) => (
                        <tr key={r.sh.id} className="border-t border-white/10 align-top">
                          <td className="w-[42%] px-2 py-2">
                            <span className="block font-medium">{r.parts.role}</span>
                            <span className="block text-xs text-gray-400">{r.parts.title}</span>
                            {r.parts.note && <span className="block text-xs text-gray-400">{r.parts.note}</span>}
                          </td>
                          <td className="px-2 py-2"><PersonCell r={r} /></td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              ))}
            </div>
          </>
        )}
      </Card>

      <Card title="Add shifts">
        <form action={addShiftsAction} className="space-y-3">
          <input type="hidden" name="event" value={id} />
          <label className="block">
            <span className={labelCls}>One shift per line: date, start, end, job, slots, senior (optional). Times are Arizona time.</span>
            <textarea name="lines" rows={6} className={inputCls + " font-mono text-sm"} placeholder={"2027-01-15, 09:00, 15:00, Arena marshal, 2\n2027-01-15, 09:00, 21:00, Floater, 1, senior"} />
          </label>
          <button className={btnGhostCls}>Add shifts</button>
        </form>
      </Card>

      <Card title="Event details">
        <form action={updateEventAction} className="space-y-3">
          <input type="hidden" name="event" value={id} />
          <EventFields e={e} />
          <button className={btnGhostCls}>Save details</button>
        </form>
      </Card>
    </Shell>
  );
}
