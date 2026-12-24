import type { Metadata } from "next";
import { baseOpenGraph } from "@/lib/seo";
import { storeReady } from "@/lib/waiver/store/db";
import { previewOnly } from "@/lib/waiver/store/guard";
import { currentEvent } from "@/lib/waiver/store/store";
import LineFlow from "./line-flow";
import { headingCls } from "./parts";

export const metadata: Metadata = {
  alternates: { canonical: "/play" },
  openGraph: { ...baseOpenGraph, url: "/play" },
  title: "Waiver and Line | Altered Combat",
  description: "Check your Altered Combat waiver, then join the laser tag line.",
  robots: { index: false, follow: true },
};

// Checked on every request, never fixed at build time.
export const dynamic = "force-dynamic";

/** Each event has its own link and QR code, so a signature is saved with the right event: /play?e=its-code. */
export default async function PlayPage({ searchParams }: { searchParams: Promise<{ e?: string | string[] }> }) {
  // Preview only, at a working address. Nobody's number is confirmed and joins aren't saved yet, so the live site must not offer this page.
  previewOnly();
  const { e } = await searchParams;
  const event = storeReady() ? await currentEvent((Array.isArray(e) ? e[0] : e) || null) : null;

  return (
    <div className="bg-[#0B0F14] px-4 pb-12 pt-28">
      <div className="mx-auto w-full max-w-md">
        {event ? (
          <LineFlow event={{ code: event.code, name: event.name }} />
        ) : (
          <>
            <h1 className={headingCls}>{storeReady() ? "This link isn’t working." : "Waivers aren’t connected here."}</h1>
            <p className="mt-3 text-lg text-[#ECECEC]">{storeReady() ? "Scan the QR code at our booth again, or ask one of our crew." : "This preview has no waiver database."}</p>
          </>
        )}
      </div>
    </div>
  );
}
