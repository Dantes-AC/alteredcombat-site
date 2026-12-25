import { currentUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDate, fmtTime, hoursBetween } from "@/lib/portal/time";

export const dynamic = "force-dynamic";

// Text that a spreadsheet could read as a formula gets a leading ' first, then every cell is quoted.
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me || me.role !== "owner" || me.status !== "active" || !me.totp_enabled) return new Response("Not allowed", { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const s = await db();
  const rows = await s<{ title: string; starts_at: Date; ends_at: Date; job: string; name: string | null; email: string | null }[]>`
    select e.title, sh.starts_at, sh.ends_at, portal_job_label(sh.id) as job, u.name, u.email from portal_shifts sh join portal_events e on e.id = sh.event_id
    left join portal_signups su on su.shift_id = sh.id and su.status = 'active' left join portal_users u on u.id = su.user_id
    where sh.event_id = ${id} order by sh.starts_at, sh.job, u.name`;
  const lines = [["Day", "Start", "End", "Hours", "Job", "Name", "Email"].join(",")];
  for (const r of rows) {
    lines.push([fmtDate(r.starts_at), fmtTime(r.starts_at), fmtTime(r.ends_at), hoursBetween(r.starts_at, r.ends_at).toFixed(2), r.job, r.name ?? "(open)", r.email ?? ""].map((v) => cell(String(v))).join(","));
  }
  return new Response(lines.join("\n") + "\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="roster.csv"', "cache-control": "no-store" },
  });
}
