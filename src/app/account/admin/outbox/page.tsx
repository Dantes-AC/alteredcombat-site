import { notFound } from "next/navigation";
import { Shell, Card } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { outboxEnabled } from "@/lib/portal/mail";
import { fmtDate, fmtTime } from "@/lib/portal/time";

// Preview only: shows emails that would have gone out, while email isn't set up.
export default async function Outbox() {
  await requireUser("owner");
  if (!outboxEnabled()) notFound();
  const s = await db();
  const mail = await s<{ id: number; to_email: string; subject: string; body: string; created_at: Date }[]>`select * from portal_outbox order by id desc limit 50`;
  return (
    <Shell title="Test email outbox" back={{ href: "/account/admin", label: "Admin" }}>
      {mail.length === 0 && <Card><p>No emails yet.</p></Card>}
      {mail.map((m) => (
        <Card key={m.id} title={m.subject}>
          <p className="text-sm text-gray-400">To {m.to_email}, {fmtDate(m.created_at)} {fmtTime(m.created_at)}</p>
          <pre className="whitespace-pre-wrap break-all text-sm">{m.body}</pre>
        </Card>
      ))}
    </Shell>
  );
}
