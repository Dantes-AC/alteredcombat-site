"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

/** After a save, brings the row or tile that was edited back into view (the "at" value in the address). */
export function ScrollToAt() {
  const at = useSearchParams().get("at");
  useEffect(() => {
    if (!at || !/^[a-z0-9-]+$/i.test(at)) return;
    const el = [document.getElementById(at), document.getElementById(`m-${at}`)].find((x) => x && x.offsetParent !== null);
    el?.scrollIntoView({ block: "center" });
  }, [at]);
  return null;
}
