import { Shell, Card, Field, Flash, btnCls, inputCls, labelCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDate } from "@/lib/portal/time";
import { postNoticeAction, archiveNoticeAction } from "../actions";

export default async function Notices({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const sp = await searchParams;
  const s = await db();
  const notices = await s<{ id: string; title: string; body: string; pinned: boolean; emailed_at: Date | null; created_at: Date; reads: number }[]>`
    select n.*, (select count(*)::int from portal_notice_reads r where r.notice_id = n.id) as reads
    from portal_notices n where not archived order by pinned desc, created_at desc`;
  return (
    <Shell title="Notices" back={{ href: "/account/admin", label: "Admin" }}>
      <Flash sp={sp} />
      <Card title="Post a notice">
        <form action={postNoticeAction} className="space-y-3">
          <Field label="Title" name="title" required />
          <label className="block"><span className={labelCls}>Message</span><textarea name="body" rows={5} required className={inputCls} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" name="pinned" className="h-5 w-5" /> Pin to the top</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="email" className="h-5 w-5" /> Also email every staff member</label>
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
