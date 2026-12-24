import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { baseOpenGraph } from "@/lib/seo";
import { findEvent, SAMPLE_EVENTS } from "@/lib/waiver/sample-events";
import LineFlow from "./line-flow";
import { headingCls } from "./parts";

export const metadata: Metadata = {
  alternates: { canonical: "/play" },
  openGraph: { ...baseOpenGraph, url: "/play" },
  title: "Waiver and Line | Altered Combat",
  description: "Check your Altered Combat waiver, then join the laser tag line.",
  robots: { index: false, follow: true },
};

export default async function PlayPage({ searchParams }: { searchParams: Promise<{ event?: string | string[] }> }) {
  // Preview only, at a working address. Waivers aren't checked and joins aren't saved yet, so the live site must not offer this page.
  if (process.env.VERCEL_ENV === "production") notFound();

  // Each event's QR code carries its id. The names come from the server, so a link can't change what the waiver says.
  const { event: id } = await searchParams;
  const found = findEvent(Array.isArray(id) ? id[0] : id);

  return (
    <div className="bg-[#0B0F14] px-4 pb-12 pt-28">
      <div className="mx-auto w-full max-w-md">
        {found.ok ? (
          <LineFlow event={found.event} events={SAMPLE_EVENTS.map(({ id, name }) => ({ id, name }))} />
        ) : (
          <>
            <h1 className={headingCls}>This link isn&apos;t working.</h1>
            <p className="mt-3 text-lg text-[#ECECEC]">Scan the QR code at our booth again, or ask one of our crew.</p>
          </>
        )}
      </div>
    </div>
  );
}
