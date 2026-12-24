import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDate, fmtDay, fmtTime } from "@/lib/portal/time";
import { formatPhoneInput } from "@/lib/portal/phone-format";
import { PrintButton } from "@/lib/portal/print-button";

const UUID = /^[0-9a-f-]{36}$/;
type Row = { day: string; starts_at: Date; ends_at: Date; title: string; role: string | null; name: string; phone: string };

/** A printable sign-in sheet for one day: who works, their phone, their shift, and blank boxes to write the times in. Owner only. */
export default async function CheckInSheet({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const s = await db();
  const [e] = await s<{ title: string; location: string; starts_on: string; ends_on: string }[]>`select title, location, starts_on::text, ends_on::text from portal_events where id = ${id}`;
  if (!e) notFound();
  const rows = await s<Row[]>`
    select to_char(sh.starts_at at time zone 'America/Phoenix', 'YYYY-MM-DD') as day, sh.starts_at, sh.ends_at,
      portal_shift_title(sh.id) as title, portal_shift_role(sh.id) as role, u.name, u.phone
    from portal_signups su join portal_shifts sh on sh.id = su.shift_id join portal_users u on u.id = su.user_id
    where sh.event_id = ${id} and su.status = 'active'
    order by sh.starts_at, u.name`;
  const whole = await s<{ name: string; phone: string }[]>`
    select u.name, u.phone from portal_event_crew c join portal_users u on u.id = c.user_id where c.event_id = ${id} order by u.name`;
  const days = [...new Set(rows.map((r) => r.day))];
  const day = days.includes(sp.day) ? sp.day : days[0];
  const list = rows.filter((r) => r.day === day);
  const cell = "border border-gray-400 px-2 py-2 align-top";

  return (
    <main className="min-h-[70vh] bg-white px-4 pb-10 pt-28 text-black sm:pt-32 print:p-0">
      <style>{"@media print { body > *:not(main) { display: none !important; } @page { margin: 0.5in; } }"}</style>
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={`/account/admin/events/${id}`} className="text-sm text-[#0C7499] hover:underline">&larr; Back to the event</Link>
          <PrintButton />
        </div>
        {days.length > 1 && (
          <nav className="flex flex-wrap gap-2 print:hidden" aria-label="Pick a day">
            {days.map((d) => (
              <Link key={d} href={`?day=${d}`} aria-current={d === day ? "page" : undefined}
                className={`rounded-lg border px-3 py-2 text-sm ${d === day ? "border-[#0C7499] bg-[#0C7499] text-white" : "border-gray-400 hover:border-[#0C7499]"}`}>
                {fmtDay(d)}
              </Link>
            ))}
          </nav>
        )}
        <header>
          <h1 className="text-2xl font-bold">{e.title}: check-in sheet</h1>
          <p className="text-sm">{day ? fmtDay(day) : "No one is on a shift yet."}{e.location ? `, ${e.location}` : ""}. Times are Arizona time.</p>
        </header>
        {list.length > 0 && (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className={cell}>Name</th><th className={cell}>Phone</th><th className={cell}>Shift</th>
                <th className={`${cell} w-24`}>Check in</th><th className={`${cell} w-24`}>Check out</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={i} className="break-inside-avoid">
                  <td className={cell}>{r.name}</td>
                  <td className={`${cell} whitespace-nowrap`}>{r.phone ? formatPhoneInput(r.phone) : ""}</td>
                  <td className={cell}>{fmtTime(r.starts_at)} to {fmtTime(r.ends_at)}<br /><span className="text-gray-700">{[r.title, r.role].filter(Boolean).join(", ")}</span></td>
                  <td className={cell}></td><td className={cell}></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {whole.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold">Signed up for the whole event</h2>
            <table className="w-full border-collapse text-sm">
              <tbody>
                {whole.map((w, i) => (
                  <tr key={i}><td className={cell}>{w.name}</td><td className={`${cell} whitespace-nowrap`}>{w.phone ? formatPhoneInput(w.phone) : ""}</td><td className={`${cell} w-24`}></td><td className={`${cell} w-24`}></td></tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <p className="text-xs text-gray-600">Printed {fmtDate(new Date())}. This sheet has phone numbers, so keep it with you and shred it after the event.</p>
      </div>
    </main>
  );
}
