"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The work-texts box crew tick themselves. With warnIfOff, sending the form with the box unticked
 * first shows a popup: "Turn on texts" ticks the box and sends; "Continue without texts" sends as is.
 */
export default function WorkTextsBox({ label, finePrint, consent, warnIfOff }: {
  label: string; finePrint: string; consent?: boolean; warnIfOff?: boolean;
}) {
  const box = useRef<HTMLInputElement>(null);
  const allowed = useRef(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!warnIfOff) return;
    const form = box.current?.form;
    if (!form) return;
    const onSubmit = (e: SubmitEvent) => {
      if (box.current?.checked || allowed.current) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setOpen(true);
    };
    form.addEventListener("submit", onSubmit, true);
    return () => form.removeEventListener("submit", onSubmit, true);
  }, [warnIfOff]);

  function send(turnOn: boolean) {
    const form = box.current?.form;
    if (!form || !box.current) return;
    if (turnOn) box.current.checked = true;
    allowed.current = true;
    setOpen(false);
    form.requestSubmit();
  }

  const links = (
    <>
      <a href="/terms-of-service" target="_blank" rel="noopener" className="text-[#41C8F5] hover:underline">Terms of Service</a>
      {" "}and{" "}
      <a href="/privacy-policy" target="_blank" rel="noopener" className="text-[#41C8F5] hover:underline">Privacy Policy</a>.
    </>
  );

  return (
    <div className="rounded-lg border border-white/10 bg-[#0B0F14] p-3">
      <label className="flex items-start gap-3">
        <input ref={box} type="checkbox" name="sms_consent" defaultChecked={consent ?? false} className="mt-0.5 h-5 w-5 shrink-0" />
        <span className="text-sm text-white">
          <strong>Work texts:</strong> {label.replace(/^Work texts: /, "")}
        </span>
      </label>
      <p className="mt-2 pl-8 text-xs leading-relaxed text-gray-400">{finePrint} {links}</p>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4" role="dialog" aria-modal="true" aria-labelledby="no-texts-title">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-[#41C8F5]/60 bg-[#1A2129] p-5 text-[#ECECEC]">
            <h2 id="no-texts-title" className="text-lg font-semibold text-white">Skip work texts?</h2>
            <p>No texts means no text reminders for your shifts and no texts when new events open. You&apos;ll have to watch your email and the staff portal yourself.</p>
            <div className="rounded-lg bg-[#0B0F14] p-3 text-xs leading-relaxed text-gray-300">
              <p className="mb-1 text-sm text-white">{label}</p>
              <p>{finePrint} {links}</p>
            </div>
            <div className="flex flex-col gap-2">
              <button type="button" autoFocus onClick={() => send(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#41C8F5] px-5 py-2.5 font-semibold text-[#0B0F14] hover:bg-[#6fd6f8]">
                Turn on texts
              </button>
              <button type="button" onClick={() => send(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-white/20 px-4 py-2 font-semibold text-gray-300 hover:bg-white/5">
                Continue without texts
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
