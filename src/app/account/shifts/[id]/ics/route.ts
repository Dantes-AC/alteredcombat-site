import { currentUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { shiftIcs } from "@/lib/portal/notify";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const s = await db();
  const [r] = await s<{ title: string; location: string; job: string; starts_at: Date; ends_at: Date; details: string }[]>`
    select e.title, e.location, e.details, portal_job_label(sh.id) as job, sh.starts_at, sh.ends_at from portal_signups su
    join portal_shifts sh on sh.id = su.shift_id join portal_events e on e.id = sh.event_id
    where su.id = ${id} and su.user_id = ${me.id} and su.status = 'active'`;
  if (!r) return new Response("Not found", { status: 404 });
  const body = shiftIcs({ uid: id, title: `${r.title}: ${r.job}`, location: r.location, start: new Date(r.starts_at), end: new Date(r.ends_at), details: r.details });
  return new Response(body, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="shift.ics"', "cache-control": "no-store" } });
}
