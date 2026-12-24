"use client";

import { useEffect, useState } from "react";

/** Running total for the ticked shifts, and the one button that signs up for all of them. */
export function PickBar({ formId, have, min, disabled }: { formId: string; have: number; min: number; disabled?: boolean }) {
  const [picked, setPicked] = useState({ n: 0, h: 0 });
  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    const count = () => {
      const boxes = [...form.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name="shift"]:checked')];
      setPicked({ n: boxes.length, h: boxes.reduce((a, b) => a + Number(b.dataset.hours || 0), 0) });
    };
    count();
    form.addEventListener("change", count);
    return () => form.removeEventListener("change", count);
  }, [formId]);
  const total = have + picked.h;
  const short = min > 0 ? Math.max(0, min - total) : 0;
  return (
    <div className="sticky bottom-3 z-10 rounded-xl border border-[#41C8F5]/60 bg-[#0B0F14]/95 p-3 shadow-lg backdrop-blur sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#ECECEC]" aria-live="polite">
          {picked.n === 0 ? "Tick the shifts you want, then sign up once." : `${picked.n} picked, ${picked.h.toFixed(1)} h.`}
          {min > 0 && (
            <span className={short > 0 ? "text-gray-300" : "text-[#41C8F5]"}>
              {" "}With these you&apos;d have {total.toFixed(1)} of {min} hours{short > 0 ? `, ${short.toFixed(1)} to go.` : ". That covers the minimum."}
            </span>
          )}
        </p>
        <button
          disabled={disabled || picked.n === 0}
          className="rounded-lg bg-[#41C8F5] px-4 py-2.5 font-semibold text-[#0B0F14] hover:bg-[#6dd6f8] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {picked.n > 1 ? `Sign up for ${picked.n} shifts` : "Sign up"}
        </button>
      </div>
    </div>
  );
}
