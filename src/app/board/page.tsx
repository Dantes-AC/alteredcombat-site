import type { Metadata } from "next";
import { Saira } from "next/font/google";
import { activation, pickQueue, type Kind } from "@/lib/line/activations";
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

/** What the screen at the arena shows: /board?e=the-event. With more than one activation there, each has its own: &a=vr. On the preview, &tv=1 shows it the way a TV will, without the test buttons, and &mix=70 tries another strength for the party colors. */
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ e?: string | string[]; a?: string | string[]; tv?: string | string[]; mix?: string | string[] }> }) {
  previewOnly();
  const { e, a, tv, mix } = await searchParams;
  const event = storeReady() ? await currentEvent((Array.isArray(e) ? e[0] : e) || null) : null;
  const queue = event && pickQueue(event.activations, Array.isArray(a) ? a[0] : a);
  const titleOf = (kind: Kind) => (event && event.activations.length > 1 ? `${activation(kind).name} Queue` : QUEUE_TITLE);
  // Covers the site's own header and footer, so it can fill a TV.
  return (
    <div className={`${saira.className} fixed inset-0 z-[60] overflow-y-auto bg-[#0B0F14]`}>
      {event && queue ? (
        <LineBoard key={queue.kind} event={{ code: event.code, name: event.name }} kind={queue.kind} title={titleOf(queue.kind)} first={await board(event, queue.kind)} crew={!tv} strength={Number(mix) >= 10 && Number(mix) <= 100 ? Number(mix) : undefined} />
      ) : event ? (
        <div className="p-8">
          <h1 className="text-3xl font-bold text-white">Which board?</h1>
          <p className="mt-2 text-lg text-gray-300">Each activation at {event.name} has its own queue, so each TV shows one.</p>
          <ul className="mt-5 flex flex-wrap gap-4">
            {event.activations.map(({ kind }) => (
              <li key={kind}><a href={`/board?e=${encodeURIComponent(event.code)}&a=${kind}${tv ? "&tv=1" : ""}`} className="inline-flex min-h-14 items-center rounded-lg border border-[#41C8F5]/70 px-6 text-xl font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10">{titleOf(kind)}</a></li>
            ))}
          </ul>
        </div>
      ) : <p className="p-8 text-xl text-white">There&apos;s no queue here right now.</p>}
    </div>
  );
}
