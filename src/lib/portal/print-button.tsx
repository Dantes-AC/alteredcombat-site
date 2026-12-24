"use client";

import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-[#41C8F5] px-4 py-2.5 font-semibold text-[#0B0F14] hover:bg-[#6dd6f8] print:hidden">
      <Printer className="h-4 w-4" aria-hidden /> Print
    </button>
  );
}
