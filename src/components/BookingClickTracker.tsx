"use client";

import { useEffect } from "react";
import { sendGAEvent } from "@next/third-parties/google";

// Sends a GA4 `book_now_click` event (and a Meta pixel `Lead` event) whenever a booking link/button is clicked.
// A booking click is any <a>/<button> that points at fareharbor.com, carries a
// FareHarbor lightframe marker, or is explicitly tagged with data-track="book".
// The listener runs in the capture phase so it fires before FareHarbor's
// lightframe (or anything else) can stop propagation.
function isBookingElement(el: HTMLAnchorElement | HTMLButtonElement, href: string): boolean {
  if (/fareharbor\.com/i.test(href)) return true;
  if (el.dataset.track === "book") return true;
  if (el.hasAttribute("data-fh-lightframe") || el.classList.contains("fh-lightframe")) return true;
  return false;
}

export default function BookingClickTracker() {
  useEffect(() => {
    function handleClick(event: MouseEvent) {
      const target = event.target as Element | null;
      const el = target?.closest?.("a, button") as HTMLAnchorElement | HTMLButtonElement | null;
      if (!el) return;

      const href = el instanceof HTMLAnchorElement ? el.href : el.getAttribute("data-href") ?? "";
      if (!isBookingElement(el, href)) return;

      const params: Record<string, string> = {
        link_url: href,
        link_text: (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 100),
      };

      const itemMatch = href.match(/\/items\/(\d+)/);
      if (itemMatch) params.item_id = itemMatch[1];
      const flowMatch = href.match(/[?&]flow=(\d+)/);
      if (flowMatch) params.flow_id = flowMatch[1];

      if ((window as { dataLayer?: unknown[] }).dataLayer) {
        sendGAEvent("event", "book_now_click", params);
      }
      window.fbq?.("track", "Lead", {
        content_name: params.link_text,
        ...(params.flow_id ? { content_ids: [params.flow_id] } : {}),
      });
    }

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, []);

  return null;
}
