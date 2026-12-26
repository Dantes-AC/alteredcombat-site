"use client";
import { useState } from "react";

/** Ticks every box in the form whose person has the picked title. */
export function TickByTitle({ formId, titles }: { formId: string; titles: { id: string; name: string }[] }) {
  const [pick, setPick] = useState(titles[0]?.id ?? "");
  if (!titles.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Title to tick" value={pick} onChange={(e) => setPick(e.target.value)}
        className="min-h-11 rounded-lg border border-white/15 bg-[#0B0F14] px-3 text-sm">
        {titles.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <button type="button" className="min-h-11 rounded-lg border border-[#41C8F5] px-3 text-sm text-[#41C8F5]"
        onClick={() => document.querySelectorAll<HTMLInputElement>(`#${formId} input[data-title="${pick}"]`).forEach((b) => { b.checked = true; })}>
        Tick everyone with this title
      </button>
    </div>
  );
}
