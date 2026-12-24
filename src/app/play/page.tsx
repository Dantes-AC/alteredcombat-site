import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { baseOpenGraph } from "@/lib/seo";
import LineFlow from "./line-flow";

export const metadata: Metadata = {
  alternates: { canonical: "/play" },
  openGraph: { ...baseOpenGraph, url: "/play" },
  title: "Waiver and Line | Altered Combat",
  description: "Check your Altered Combat waiver, then join the laser tag line.",
  robots: { index: false, follow: true },
};

export default function PlayPage() {
  // Preview only, at a working address. Waivers aren't checked and joins aren't saved yet, so the live site must not offer this page.
  if (process.env.VERCEL_ENV === "production") notFound();

  return (
    <div className="bg-[#0B0F14] px-4 pb-12 pt-28">
      <div className="mx-auto w-full max-w-md">
        <LineFlow />
      </div>
    </div>
  );
}
