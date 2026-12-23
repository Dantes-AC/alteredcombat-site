import Link from "next/link";
import { Shell, Card, Flash, btnCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDay } from "@/lib/portal/time";
import { createEventAction } from "../actions";
import EventFields from "./form";

export default async function Events({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const sp = await searchParams;
  const s = await db();
  const events = await s<{ id: string; title: string; starts_on: string; ends_on: string; published: boolean; past: boolean }[]>`
    select id, title, starts_on::text, ends_on::text, published_at is not null as published,
      ends_on < (now() at time zone 'America/Phoenix')::date as past
    from portal_events order by past, starts_on`;
  const current = events.filter((e) => !e.past);
  const past = events.filter((e) => e.past);
  return (
    <Shell title="Events and shifts" back={{ href: "/account/admin", label: "Admin" }}>
      <Flash sp={sp} />
      <Card title="Events">
        {current.length === 0 && <p className="text-gray-400">No upcoming events.</p>}
        {current.map((e) => (
          <Link key={e.id} href={`/account/admin/events/${e.id}`} className="block rounded-lg border border-white/10 p-3 hover:border-[#41C8F5]/60">
            <p className="font-semibold">{e.title} {!e.published && <span className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-xs">Draft</span>}</p>
            <p className="text-sm text-gray-300">{fmtDay(e.starts_on)}{e.ends_on !== e.starts_on ? ` to ${fmtDay(e.ends_on)}` : ""}</p>
          </Link>
        ))}
        {past.length > 0 && (
          <details className="text-sm text-gray-400">
            <summary className="cursor-pointer">History ({past.length} past events)</summary>
            {past.map((e) => <p key={e.id}><Link href={`/account/admin/events/${e.id}`} className="underline">{e.title}</Link></p>)}
          </details>
        )}
      </Card>
      <Card title="Add an event">
        <form action={createEventAction} className="space-y-3">
          <EventFields />
          <button className={btnCls}>Save as draft</button>
        </form>
      </Card>
    </Shell>
  );
}
