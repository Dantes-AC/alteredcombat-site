"use client";

import { usePathname } from "next/navigation";
import { GoogleAnalytics } from "@next/third-parties/google";
import BookingClickTracker from "@/components/BookingClickTracker";
import MetaPixel from "@/components/MetaPixel";

// Marketing trackers run on the public site only. Account pages (sign-in, reset and invite links,
// two-step setup) never load them, so their addresses and contents never reach Meta or Google.
export default function SiteTrackers({ gaId }: { gaId?: string }) {
  const path = usePathname() || "";
  if (path === "/account" || path.startsWith("/account/")) return null;
  return (
    <>
      <BookingClickTracker />
      <MetaPixel />
      {gaId && <GoogleAnalytics gaId={gaId} />}
    </>
  );
}
