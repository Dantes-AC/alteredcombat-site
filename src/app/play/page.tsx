import type { Metadata } from "next";
import { baseOpenGraph } from "@/lib/seo";
import { saira } from "@/lib/fonts";
import { storeReady } from "@/lib/waiver/store/db";
import { previewOnly } from "@/lib/waiver/store/guard";
import { invite, phase } from "@/lib/line/store";
import { sayDay } from "@/lib/line/when";
import { currentEvent, freshNumber } from "@/lib/waiver/store/store";
import { QUEUE_TITLE } from "@/lib/line/wording";
import LineFlow from "./line-flow";
import { headingCls } from "./parts";

export const metadata: Metadata = {
  alternates: { canonical: "/play" },
  openGraph: { ...baseOpenGraph, url: "/play" },
  title: `Waiver and ${QUEUE_TITLE} | Altered Combat`,
  description: "Check your Altered Combat waiver, then join the queue.",
  robots: { index: false, follow: true },
};

// Checked on every request, never fixed at build time.
export const dynamic = "force-dynamic";

/**
 * Each event has its own link and QR code, so a signature is saved with the right event: /play?e=its-code.
 * With &queue=1 it opens on the live queue instead of the waiver check. That's the link in the waiver email, and it says nothing about who got it.
 */
export default async function PlayPage({ searchParams }: { searchParams: Promise<{ e?: string | string[]; g?: string | string[]; queue?: string | string[] }> }) {
  // Preview only, at a working address. Nobody's number is confirmed yet, so the live site must not offer this page.
  previewOnly();
  const { e, g, queue } = await searchParams;
  const event = storeReady() ? await currentEvent((Array.isArray(e) ? e[0] : e) || null) : null;
  // A friend's group link is the event's link with the group's code on the end: /play?e=its-code&g=the-group
  const code = Array.isArray(g) ? g[0] : g;
  const from = event && code ? await invite(event, code) : null;

  const when = event && { phase: phase(event), firstDay: sayDay(event.starts_on) };

  return (
    <div className={`${saira.className} bg-[#0B0F14] px-4 pb-12 pt-28`}>
      <div className="mx-auto w-full max-w-md">
        {event && queue && when?.phase === "over" ? (
          <>
            <h1 className={headingCls}>{event.name} is over.</h1>
            <p className="mt-3 text-lg text-[#ECECEC]">The queue is closed. We hope to see you at the next one.</p>
          </>
        ) : event && when ? (
          <LineFlow event={{ code: event.code, name: event.name, activations: event.activations, ...when }} from={from} lostGroup={Boolean(code) && !from} toQueue={Boolean(queue)} fresh={await freshNumber()} />
        ) : (
          <>
            <h1 className={headingCls}>{storeReady() ? "This link isn’t working." : "Waivers aren’t connected here."}</h1>
            <p className="mt-3 text-lg text-[#ECECEC]">{storeReady() ? "Scan the QR code at the arena again, or ask one of our crew." : "This preview has no waiver database."}</p>
          </>
        )}
      </div>
    </div>
  );
}
