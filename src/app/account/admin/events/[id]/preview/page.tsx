import { notFound } from "next/navigation";
import Link from "next/link";
import { Monitor, Smartphone } from "lucide-react";
import { Shell } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";

const UUID = /^[0-9a-f-]{36}$/;

/** Shows the crew's event page inside a phone-sized or computer-sized frame. Works for drafts too. */
export default async function CrewPreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const s = await db();
  const [e] = await s<{ title: string; published_at: Date | null }[]>`select title, published_at from portal_events where id = ${id}`;
  if (!e) notFound();
  const phone = sp.view !== "computer";
  const tab = (on: boolean) => `inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold ${on ? "border-[#41C8F5] bg-[#41C8F5] text-[#0B0F14]" : "border-white/20 text-[#ECECEC] hover:border-[#41C8F5]"}`;
  return (
    <Shell title={`${e.title}: crew view`} back={{ href: `/account/admin/events/${id}`, label: "Back to the event" }}>
      <p className="text-sm text-gray-300">This is the page crew see{e.published_at ? "" : " once you publish"}. Buttons in it do nothing. Your own sign-ups, if any, show as yours.</p>
      <div className="flex gap-2">
        <Link href="?view=phone" className={tab(phone)} aria-current={phone ? "page" : undefined}><Smartphone className="h-4 w-4" aria-hidden /> Phone</Link>
        <Link href="?view=computer" className={tab(!phone)} aria-current={!phone ? "page" : undefined}><Monitor className="h-4 w-4" aria-hidden /> Computer</Link>
      </div>
      <div className={phone ? "mx-auto w-[390px] max-w-full" : "w-full overflow-x-auto"}>
        <iframe
          title="Crew view"
          src={`/account/events/${id}?preview=1&frame=1`}
          className={`block rounded-xl border border-white/20 bg-[#0B0F14] ${phone ? "h-[760px] w-full" : "h-[760px] w-[1100px] max-w-none"}`}
        />
      </div>
    </Shell>
  );
}
