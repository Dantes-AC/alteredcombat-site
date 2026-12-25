"use client";

import { useEffect } from "react";

/** Takes the one-time token out of the address bar once the page has it, so it isn't kept in history or shared by copying the link. */
export function StripToken() {
  useEffect(() => {
    const u = new URL(window.location.href);
    if (!u.searchParams.has("token")) return;
    u.searchParams.delete("token");
    window.history.replaceState(window.history.state, "", u.pathname + (u.search ? u.search : "") + u.hash);
  }, []);
  return null;
}
