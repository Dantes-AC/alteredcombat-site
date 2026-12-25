import { notFound } from "next/navigation";
import { Shell, Card, Field, Flash, btnCls, inputCls, labelCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDate } from "@/lib/portal/time";
import { postNoticeAction, archiveNoticeAction } from "../../../actions";

const UUID = /^[0-9a-f-]{36}$/;

/** Notices for one event. Every active crew member who can see the event sees them, while it's published and coming up. */
export default async function EventNotices({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const s = await db();
  const [ev] = await s<{ title: string; published: boolean; crew: number }[]>`
    select title, published_at is not null as published,
      (select count(*)::int from portal_users u where u.status = 'active' and u.role = 'staff' and portal_sees_event(e.id, u.id)) as crew
    from portal_events e where id = ${id}`;
  if (!ev) notFound();
  const notices = await s<{ id: string; title: string; body: string; pinned: boolean; emailed_at: Date | null; created_at: Date; reads: number }[]>`
    select n.*, (select count(*)::int from portal_notice_reads r where r.notice_id = n.id) as reads
    from portal_notices n where n.event_id = ${id} and not archived order by pinned desc, created_at desc`;
  return (
    <Shell title="Notices" back={{ href: `/account/admin/events/${id}`, label: ev.title }}>
      <Flash sp={sp} />
      <p className="text-sm text-gray-300">Notices for {ev.title} show on the dashboard of every active crew member who can see the event ({ev.crew} {ev.crew === 1 ? "person" : "people"} right now){ev.published ? "" : " once you publish it"}. Email goes out only when you tick the box.</p>
      <Card title="Post a notice">
        <form action={postNoticeAction} className="space-y-3">
          <input type="hidden" name="event" value={id} />
          <Field label="Title" name="title" required />
          <label className="block"><span className={labelCls}>Message</span><textarea name="body" rows={5} required className={inputCls} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" name="pinned" className="h-5 w-5" /> Pin to the top</label>
          {ev.published
            ? <label className="flex items-center gap-2"><input type="checkbox" name="email" className="h-5 w-5" /> Also email them ({ev.crew})</label>
            : <p className="text-sm text-gray-400">This event is a draft, so nobody is emailed.</p>}
          <button className={btnCls}>Post</button>
        </form>
      </Card>
      <Card title="Showing on dashboards">
        {notices.length === 0 && <p className="text-gray-400">None.</p>}
        {notices.map((n) => (
          <div key={n.id} className="rounded-lg border border-white/10 p-3">
            <p className="font-semibold">{n.pinned ? "Pinned: " : ""}{n.title}</p>
            <p className="whitespace-pre-line text-sm">{n.body}</p>
            <p className="text-xs text-gray-400">{fmtDate(n.created_at)}{n.emailed_at ? ", emailed" : ""}, {n.reads} read</p>
            <form action={archiveNoticeAction}><input type="hidden" name="notice" value={n.id} /><button className="text-sm text-gray-400 hover:underline">Move to history</button></form>
          </div>
        ))}
      </Card>
    </Shell>
  );
}
