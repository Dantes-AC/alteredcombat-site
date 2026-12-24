"use client";

import { useEffect, useRef, useState } from "react";
import { SAMPLE_NOT_SIGNED, SAMPLE_ON_RECORD, type WaiverPlayer } from "@/lib/line/join";
import JoinForm from "./join-form";
import { ghostCls, headingCls, PreviewNote, primaryCls } from "./parts";

type Step = "check" | "sign" | "ask" | "join" | "notNow";

/**
 * QR code, waiver check, then join the line or not. The steps share one address on purpose:
 * every visit, link, and refresh starts at the waiver check, so nobody can land on the line step.
 */
export default function LineFlow() {
  const [step, setStep] = useState<Step>("check");
  const [player, setPlayer] = useState<WaiverPlayer | null>(null);
  const [justSigned, setJustSigned] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  function startOver() {
    setPlayer(null);
    setJustSigned(false);
    setStep("check");
  }

  return (
    <>
      <PreviewNote>Preview with made-up players. Nothing is saved, and no texts go out.</PreviewNote>

      {step === "check" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>First, your waiver.</h1>
          <p className="mt-3 text-[#ECECEC]">Every player needs a waiver before they play. We&apos;ll check if you already have one.</p>
          <div className="mt-6 space-y-3 rounded-xl border border-dashed border-white/30 p-4">
            <p className="text-sm text-gray-300">Placeholder: the real waiver check goes here. For now, pick a made-up player.</p>
            <button type="button" className={ghostCls} onClick={() => { setPlayer(SAMPLE_ON_RECORD); setStep("ask"); }}>
              Sam P. has a waiver
            </button>
            <button type="button" className={ghostCls} onClick={() => { setPlayer(SAMPLE_NOT_SIGNED); setStep("sign"); }}>
              Riley M. doesn&apos;t have one
            </button>
          </div>
        </>
      )}

      {step === "sign" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Sign your waiver.</h1>
          <p className="mt-3 text-[#ECECEC]">We didn&apos;t find a waiver for you, so let&apos;s do that first.</p>
          <div className="mt-6 space-y-3 rounded-xl border border-dashed border-white/30 p-4">
            <p className="text-sm text-gray-300">Placeholder: the waiver form goes here. It isn&apos;t built yet, and nothing is signed.</p>
            <button type="button" className={ghostCls} onClick={() => { setJustSigned(true); setStep("ask"); }}>
              Pretend it&apos;s signed
            </button>
          </div>
        </>
      )}

      {step === "ask" && (
        <>
          <p role="status" className="mb-5 rounded-lg border border-green-400/60 bg-[#1A2129] px-4 py-3 text-lg font-semibold text-white">
            {justSigned ? "Your waiver is done." : "You already have a waiver on record."}
          </p>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Want to join the laser tag line?</h1>
          <div className="mt-6 space-y-3">
            <button type="button" className={primaryCls} onClick={() => setStep("join")}>Yes, join the line</button>
            <button type="button" className={ghostCls} onClick={() => setStep("notNow")}>No, not right now</button>
          </div>
        </>
      )}

      {step === "join" && player && <JoinForm player={player} onNeedsWaiver={startOver} />}

      {step === "notNow" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>You&apos;re all set.</h1>
          <p className="mt-3 text-lg text-[#ECECEC]">
            Your waiver is on record, and you&apos;re not in line. Want to play later? Scan the QR code at our booth again.
          </p>
          <button type="button" className="mt-6 text-sm text-gray-300 underline" onClick={startOver}>Preview only: start over</button>
        </>
      )}
    </>
  );
}
