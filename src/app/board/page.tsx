import type { Metadata } from "next";
import { Saira } from "next/font/google";
import { board } from "@/lib/line/store";
import { QUEUE_TITLE } from "@/lib/line/wording";
import { storeReady } from "@/lib/waiver/store/db";
import { previewOnly } from "@/lib/waiver/store/guard";
import { currentEvent } from "@/lib/waiver/store/store";
import LineBoard from "./line-board";

/** Saira with its width setting, which the board needs to fit long names. */
const saira = Saira({ subsets: ["latin"], axes: ["wdth"], display: "swap" });

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `${QUEUE_TITLE} | Altered Combat`, robots: { index: false, follow: false } };

/** What the screen at the arena shows: /board?e=the-event. On the preview, &tv=1 shows it the way a TV will, without the test buttons. */
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ e?: string | string[]; tv?: string | string[] }> }) {
  previewOnly();
  const { e, tv } = await searchParams;
  const event = storeReady() ? await currentEvent((Array.isArray(e) ? e[0] : e) || null) : null;
  // Covers the site's own header and footer, so it can fill a TV.
  return (
    <div className={`${saira.className} fixed inset-0 z-[60] overflow-y-auto bg-[#0B0F14]`}>
      {event ? <LineBoard event={{ code: event.code, name: event.name }} first={await board(event)} crew={!tv} /> : <p className="p-8 text-xl text-white">There&apos;s no queue here right now.</p>}
    </div>
  );
}
