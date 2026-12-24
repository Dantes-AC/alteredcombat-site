import type { ReactNode } from "react";

export const primaryCls =
  "inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-[#41C8F5] px-5 py-3 text-lg font-bold text-[#0B0F14] hover:bg-[#6fd6f8] disabled:opacity-60";
export const ghostCls =
  "inline-flex min-h-12 w-full items-center justify-center rounded-lg border border-[#41C8F5]/70 px-5 py-3 text-lg font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10 disabled:opacity-60";
export const headingCls =
  "font-[family-name:var(--font-teko)] text-4xl font-semibold leading-none text-white focus:outline-none sm:text-5xl";

/** Dashed box for anything players won't see on the real page. */
export function PreviewNote({ children }: { children: ReactNode }) {
  return <div className="mb-5 rounded-lg border border-dashed border-white/30 px-3 py-2 text-sm text-gray-300">{children}</div>;
}
