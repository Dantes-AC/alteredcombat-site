"use client";

import { useEffect, useRef, useState } from "react";
import { NEW_WAIVER_ID, SAMPLE_COVERS, SAMPLE_ON_RECORD, type WaiverPlayer } from "@/lib/line/join";
import { shortName, type Adult, type Covered } from "@/lib/waiver/waiver";
import JoinForm from "./join-form";
import WaiverForm from "./waiver-form";
import { ghostCls, headingCls, linkBtnCls, PreviewNote, primaryCls } from "./parts";

type Step = "check" | "waiver" | "ask" | "join" | "notNow";

/**
 * QR code, waiver check, then join the line or not. The steps share one address on purpose:
 * every visit, link, and refresh starts at the waiver check, so nobody can land on the line step.
 */
export default function LineFlow() {
  const [step, setStep] = useState<Step>("check");
  const [player, setPlayer] = useState<WaiverPlayer>(SAMPLE_ON_RECORD);
  const [covers, setCovers] = useState<string[]>([]);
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

  function onRecord() {
    setPlayer(SAMPLE_ON_RECORD);
    setCovers(SAMPLE_COVERS);
    setJustSigned(false);
    setStep("ask");
  }

  function signed(people: Covered[], adult: Adult) {
    // The first covered player goes on the board: the adult when they play, otherwise the first kid.
    const lead = people[0];
    setPlayer({ waiverId: NEW_WAIVER_ID, firstName: lead.first, lastInitial: lead.last.charAt(0).toUpperCase(), mobile: adult.mobile, players: people.length });
    setCovers(people.map(shortName));
    setJustSigned(true);
    setStep("ask");
  }

  return (
    <>
      <PreviewNote>Preview: use made-up names only. Nothing is saved, and no texts go out.</PreviewNote>

      {step === "check" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>First, your waiver.</h1>
          <p className="mt-3 text-[#ECECEC]">Every player needs a waiver before they play. We&apos;ll check if you already have one.</p>
          <div className="mt-6 space-y-3 rounded-xl border border-dashed border-white/30 p-4">
            <p className="text-sm text-gray-300">Placeholder: the real waiver check goes here. For now, pick a made-up player.</p>
            <button type="button" className={ghostCls} onClick={onRecord}>Sam P. has a waiver</button>
            <button type="button" className={ghostCls} onClick={() => setStep("waiver")}>Riley M. doesn&apos;t have one</button>
          </div>
        </>
      )}

      {step === "waiver" && <WaiverForm onDone={signed} />}

      {step === "ask" && (
        <>
          <div role="status" className="mb-6 rounded-lg border border-green-400/60 bg-[#1A2129] px-4 py-3">
            <p className="text-lg font-semibold text-white">{justSigned ? "Your waiver is done." : "You already have a waiver on record."}</p>
            <p className="mt-1 text-[#ECECEC]">It covers {new Intl.ListFormat("en-US").format(covers)}</p>
            <button type="button" className={linkBtnCls} onClick={() => setStep("waiver")}>Someone missing? Fill out a new waiver</button>
          </div>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Want to join the laser tag line now?</h1>
          <div className="mt-6 space-y-3">
            <button type="button" className={primaryCls} onClick={() => setStep("join")}>Yes, join the line</button>
            <button type="button" className={ghostCls} onClick={() => setStep("notNow")}>No, not right now</button>
          </div>
        </>
      )}

      {step === "join" && <JoinForm player={player} onNeedsWaiver={() => setStep("check")} />}

      {step === "notNow" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>You&apos;re all set.</h1>
          <p className="mt-3 text-lg text-[#ECECEC]">
            Your waiver is on record, and you&apos;re not in line. Want to play later? Scan the QR code at our booth again.
          </p>
          <button type="button" className="mt-6 text-sm text-gray-300 underline" onClick={() => setStep("check")}>Preview only: start over</button>
        </>
      )}
    </>
  );
}
