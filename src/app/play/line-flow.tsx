"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { NEW_WAIVER_ID, type WaiverPlayer } from "@/lib/line/join";
import { formatPhone, normalizePhone } from "@/lib/line/phone";
import { everyoneOn, inUse, needNewSignature, needOwnWaiver, playersOn, shortName, signedFor, type Acceptance, type Adult, type Kid, type Mode, type SignedCopy } from "@/lib/waiver/waiver";
import { checkWaiver } from "./actions";
import AddForm from "./add-form";
import JoinForm from "./join-form";
import WaiverForm from "./waiver-form";
import { ghostCls, headingCls, linkBtnCls, PhoneField, PreviewNote, primaryCls } from "./parts";

type Step = "check" | "none" | "waiver" | "add" | "updated" | "signNew" | "own" | "ask" | "join" | "notNow";

const SAMPLES = [
  ["(602) 555-0123", "Sam, one player"],
  ["(602) 555-0164", "Jordan, who signed for just their kids"],
  ["(602) 555-0178", "Taylor and a kid, on an older waiver"],
  ["(602) 555-0192", "Robin, with a kid who is 18 now"],
  ["(602) 555-0136", "Lee, on an older waiver, with a kid who is 18 now"],
  ["(602) 555-0145", "a family of four, two adults"],
  ["(602) 555-0187", "Riley, no waiver yet"],
];

/**
 * QR code, waiver check, then join the line or not. The steps share one address on purpose:
 * every visit, link, and refresh starts at the waiver check, so nobody can land on the line step.
 */
export default function LineFlow() {
  const [step, setStep] = useState<Step>("check");
  const [mobile, setMobile] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [player, setPlayer] = useState<WaiverPlayer | null>(null);
  const [copies, setCopies] = useState<SignedCopy[]>([]);
  /** The copy signed on this visit, if there is one. */
  const [justSigned, setJustSigned] = useState<SignedCopy | null>(null);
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

  /** The 18-year-old who is signing their own waiver right now, as "Drew M.". */
  const [ownFor, setOwnFor] = useState("");
  const outdated = needNewSignature(copies);
  const grown = needOwnWaiver(copies);

  /** Hands everyone the waivers cover to the line. The first one's name goes on the board, and they can change it. */
  function showCopies(waiverId: string, list: SignedCopy[], number: string, signed: SignedCopy | null) {
    const names = everyoneOn(list);
    // Someone already set to join stays the name on the board when another person on the number signs.
    const kept = signed && player && player.mobile === number ? names.find((n) => n === `${player.firstName} ${player.lastInitial}.`) : undefined;
    setCopies(list);
    setJustSigned(signed);
    if (names.length === 0) {
      // On record, but nobody is covered right now. Someone signs before anything about the line.
      setPlayer(null);
      setStep("updated");
      return;
    }
    const [, firstName, lastInitial] = /^(.*) (\S)\.$/.exec(kept ?? names[0]) ?? ["", names[0], ""];
    setPlayer({ waiverId, firstName, lastInitial, mobile: number, covers: names.length });
    setStep("ask");
  }

  async function check(e: FormEvent) {
    e.preventDefault();
    if (!normalizePhone(mobile)) {
      setError(mobile.trim() ? "Check the number. It needs 10 digits, starting with a real area code." : "Enter your mobile number.");
      document.getElementById("check-mobile")?.focus();
      return;
    }
    setPending(true);
    try {
      // The real version confirms the number with a one-time code here, before showing anyone's name.
      const found = await checkWaiver(mobile);
      if (found) showCopies(found.waiverId, found.copies, mobile, null);
      else {
        // Nobody from an earlier number carries over.
        setPlayer(null);
        setCopies([]);
        setStep("none");
      }
    } catch {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  function signed(mode: Mode, adult: Adult, kids: Kid[], accepted: Acceptance) {
    const copy = newCopy(mode, adult, kids, accepted);
    // A new waiver on the same number adds to the people already on record.
    const already = normalizePhone(adult.mobile) === normalizePhone(player?.mobile ?? mobile) ? copies : [];
    showCopies(NEW_WAIVER_ID, [...already, copy], adult.mobile, copy);
  }

  /** An 18-year-old's own waiver goes next to the family's, even when they gave their own number. */
  function signedOwn(mode: Mode, adult: Adult, kids: Kid[], accepted: Acceptance) {
    const own = newCopy(mode, adult, kids, accepted);
    showCopies(NEW_WAIVER_ID, [...copies, own], player?.mobile ?? adult.mobile, own);
  }

  /** The new copy takes over, and the earlier one stays on record exactly as it was signed. */
  function signedAgain(copy: SignedCopy, replaces: SignedCopy) {
    const kept = copies.map((c) => (c.id === replaces.id ? { ...c, replacedBy: copy.id } : c));
    showCopies(NEW_WAIVER_ID, [...kept, copy], player?.mobile ?? mobile, copy);
  }

  /** One box for each player who has turned 18 since someone signed for them. */
  const ownWaivers = grown.map((n) => (
    <div key={n} className="rounded-lg border border-[#FF6B6B]/80 bg-[#1A2129] px-4 py-3">
      <p className="text-[#ECECEC]"><strong className="text-white">{n} is 18 now.</strong> They need to sign their own waiver before they play.</p>
      <button type="button" className={linkBtnCls} onClick={() => { setOwnFor(n); setStep("own"); }}>I&apos;m {n} Sign my own waiver</button>
    </div>
  ));

  return (
    <>
      <PreviewNote>Preview: use made-up names only. Nothing is saved, and no texts go out.</PreviewNote>

      {step === "check" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>First, your waiver.</h1>
          <p className="mt-3 text-[#ECECEC]">Every player needs a waiver before they play. Enter your mobile number, and we&apos;ll check if you have one.</p>
          <form noValidate onSubmit={check} className="mt-6 space-y-4">
            <PhoneField id="check-mobile" value={mobile} onChange={(v) => { setError(""); setMobile(v); }} error={error} describedBy="check-help" />
            <p id="check-help" className="text-sm text-gray-300">Signed a waiver before? Check for it using your phone number.</p>
            <button className={primaryCls} disabled={pending}>Check my waiver</button>
          </form>
          <div className="mt-6 rounded-lg border border-dashed border-white/30 px-3 py-2 text-sm text-gray-300">
            <p>Preview only, made-up numbers to try:</p>
            <ul>
              {SAMPLES.map(([number, who]) => (
                <li key={number}>
                  <button type="button" className={linkBtnCls} onClick={() => { setError(""); setMobile(number); }}>{number}</button> {who}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {step === "none" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>We don&apos;t see a waiver for that number.</h1>
          <p className="mt-3 text-[#ECECEC]">We checked {formatPhone(mobile)}. Fill one out now.</p>
          <div className="mt-6 space-y-3">
            <button type="button" className={primaryCls} onClick={() => setStep("waiver")}>Fill out a waiver</button>
            <button type="button" className={ghostCls} onClick={() => setStep("check")}>Try another number</button>
          </div>
        </>
      )}

      {step === "waiver" && <WaiverForm mobile={player?.mobile ?? mobile} onDone={signed} />}

      {step === "add" && (
        <AddForm copies={inUse(copies)} onDone={signedAgain} onNew={() => setStep("waiver")} onBack={() => setStep("ask")} />
      )}

      {step === "updated" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>
            {outdated.length > 0 ? <>We&apos;ve updated our waiver.</> : <>Time for your own waiver.</>}
          </h1>
          {outdated.length > 0 && (
            <>
              <p className="mt-3 text-[#ECECEC]">
                Please sign the new one before you join the line. We filled in who&apos;s on it: {list(outdated.flatMap(playersOn))}
              </p>
              <button type="button" className={`mt-5 ${primaryCls}`} onClick={() => setStep("signNew")}>Sign the new waiver</button>
            </>
          )}
          <div className="mt-6 space-y-3">
            {ownWaivers}
            <button type="button" className={ghostCls} onClick={() => setStep("check")}>Try another number</button>
          </div>
        </>
      )}

      {step === "own" && (
        // Their number starts empty, since this one is probably a parent's.
        <WaiverForm mobile="" ownFor={ownFor.replace(/ \S\.$/, "")} onDone={signedOwn} onBack={() => setStep(player ? "ask" : "updated")} />
      )}

      {step === "signNew" && (
        <AddForm updated copies={outdated} onDone={signedAgain} onNew={() => setStep("waiver")} onBack={() => setStep(player ? "ask" : "updated")} />
      )}

      {step === "ask" && (
        <>
          {justSigned && (
            <PreviewNote>
              <p className="font-semibold text-white">Preview only: what would be on record</p>
              <ul className="mt-1 space-y-2">
                {[...copies].reverse().map((c) => (
                  <li key={c.id}>
                    <p className="font-semibold text-gray-100">
                      {c.id === justSigned.id ? "New signed copy" : c.replacedBy ? "Earlier copy, kept as it was signed" : outdated.includes(c) ? "Also on this number, on an older version" : "Also on this number"}
                    </p>
                    <p>Covers {list(signedFor(c))}{c.turned18?.length ? ` ${list(c.turned18)} is 18 now.` : ""}</p>
                    <p>Signed by {c.signer} {new Date(c.signedAt).toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })} Arizona time.</p>
                    <p>Version: {c.version}.</p>
                    {c.offers !== undefined && <p>Offers and news by email: {c.offers ? "yes" : "no"}.</p>}
                  </li>
                ))}
              </ul>
            </PreviewNote>
          )}
          <div role="status" className="mb-6 rounded-lg border border-green-400/60 bg-[#1A2129] px-4 py-3">
            <p className="text-lg font-semibold text-white">{justSigned ? "Your waiver is done." : "You already have a waiver on record."}</p>
            <p className="mt-1 text-[#ECECEC]">It covers {list(everyoneOn(copies))}</p>
            <button type="button" className={linkBtnCls} onClick={() => setStep("add")}>Someone missing? Add them</button>
          </div>
          {outdated.length > 0 && (
            <div className="mb-6 rounded-lg border border-[#FF6B6B]/80 bg-[#1A2129] px-4 py-3">
              <p className="text-[#ECECEC]"><strong className="text-white">Not covered yet:</strong> {list(outdated.flatMap(playersOn))} We&apos;ve updated our waiver, so they need the new one.</p>
              <button type="button" className={linkBtnCls} onClick={() => setStep("signNew")}>Sign the new waiver</button>
            </div>
          )}
          {grown.length > 0 && <div className="mb-6 space-y-3">{ownWaivers}</div>}
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Want to join the laser tag line now?</h1>
          <div className="mt-6 space-y-3">
            <button type="button" className={primaryCls} onClick={() => setStep("join")}>Yes, join the line</button>
            <button type="button" className={ghostCls} onClick={() => setStep("notNow")}>No, not right now</button>
          </div>
        </>
      )}

      {step === "join" && player && <JoinForm player={player} onNeedsWaiver={() => setStep("check")} />}

      {step === "notNow" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>You&apos;re all set.</h1>
          <p className="mt-3 text-lg text-[#ECECEC]">
            Your waiver is on record, and you&apos;re not in line. Want to play later? Scan the QR code at our booth again.
          </p>
          <button type="button" className="mt-6 text-sm text-gray-300 underline" onClick={() => window.location.reload()}>Preview only: start over</button>
        </>
      )}
    </>
  );
}

function list(names: string[]): string {
  return new Intl.ListFormat("en-US").format(names);
}

function newCopy(mode: Mode, adult: Adult, kids: Kid[], accepted: Acceptance): SignedCopy {
  return {
    id: `new-${accepted.at}`, signer: shortName(adult), signerPlays: mode !== "kids", kids: mode === "self" ? [] : kids.map(shortName),
    signedAt: accepted.at, version: accepted.version, offers: accepted.offers,
  };
}
