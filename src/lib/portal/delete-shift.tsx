"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { NavForm } from "./nav-form";

/** Trash can at the end of a row. Empty shifts ask once; filled shifts can't be deleted and say why. */
export function DeleteShift({ event, shift, filled }: { event: string; shift: string; filled: boolean }) {
  const [step, setStep] = useState<"idle" | "ask" | "why">("idle");
  if (step === "ask") {
    return (
      <NavForm run="deleteShiftAction" className="flex flex-col items-end gap-1 text-xs">
        <input type="hidden" name="event" value={event} /><input type="hidden" name="shift" value={shift} />
        <span className="text-gray-300">Delete?</span>
        <span className="flex gap-1">
          <button className="rounded bg-[#D62828] px-2 py-1 font-semibold text-white">Yes</button>
          <button type="button" onClick={() => setStep("idle")} className="rounded border border-white/20 px-2 py-1 text-gray-200">No</button>
        </span>
      </NavForm>
    );
  }
  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        aria-label={filled ? "Delete shift (not available: someone is on it)" : "Delete shift"}
        aria-disabled={filled || undefined}
        title={filled ? "Take the people off this shift before deleting it" : "Delete shift"}
        onClick={() => setStep(filled ? (step === "why" ? "idle" : "why") : "ask")}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${filled ? "cursor-not-allowed text-gray-600" : "text-gray-400 hover:bg-white/10 hover:text-[#ff8080]"}`}
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
      </button>
      {step === "why" && <span role="status" className="w-24 text-right text-xs text-gray-400">Take people off first</span>}
    </div>
  );
}
