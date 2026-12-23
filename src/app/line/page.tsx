import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { baseOpenGraph } from "@/lib/seo";
import { SAMPLE_PLAYER } from "@/lib/line/join";
import JoinForm from "./join-form";

export const metadata: Metadata = {
  alternates: { canonical: "/line" },
  openGraph: { ...baseOpenGraph, url: "/line" },
  title: "Join the Line | Altered Combat",
  description: "Join the Altered Combat laser tag line and get a text when your turn is close.",
  robots: { index: false, follow: true },
};

export default function LinePage() {
  // Preview only. Joins aren't saved yet, so the live site must not offer this page.
  if (process.env.VERCEL_ENV === "production") notFound();

  return (
    <div className="bg-[#0B0F14] px-4 pb-12 pt-28">
      <div className="mx-auto w-full max-w-md">
        <JoinForm player={SAMPLE_PLAYER} />
      </div>
    </div>
  );
}
