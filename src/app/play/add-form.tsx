"use client";

import { useEffect, useRef, useState } from "react";
import type { Kind } from "@/lib/line/activations";
import { ageOn, checkBoxes, checkKids, kidsNow, shortName, type Errors, type Kid, type SignedCopy } from "@/lib/waiver/waiver";
import { SAY } from "@/lib/waiver/screens";
import { WAIVER_VERSION } from "@/lib/waiver/wording";
import type { NewCopy } from "@/lib/waiver/store/store";
import { cardCls, ErrorText, ghostCls, headingCls, linkBtnCls, primaryCls } from "./parts";
import { AgeBanner, KidCard, WaiverAndBoxes } from "./waiver-parts";

type Step = "signer" | "people" | "sign";

/**
 * "Someone missing?" Opens the waiver on record with everyone still listed, so only the new person gets typed in.
 * Ends in a new signed copy. The earlier copy is passed along untouched and never edited.
 * With updated set, it's for a waiver whose wording has changed: the same people, straight to the new waiver.
 */
export default function AddForm({ copies, here, updated = false, onDone, onNew, onBack }: {
  copies: SignedCopy[]; /** What the event has to play, for the age line. */ here: Kind[]; updated?: boolean; onDone: (copy: NewCopy) => Promise<{ errors?: Errors; message: string } | undefined>; onNew: () => void; onBack: () => void;
}) {
  const [step, setStep] = useState<Step>(copies.length > 1 ? "signer" : updated ? "sign" : "people");
  const [old, setOld] = useState(copies[0]);
  const [playing, setPlaying] = useState(old.signerPlays);
  // Someone who's already playing is here to add a kid, so that box is open and waiting.
  const [added, setAdded] = useState<Kid[]>(old.signerPlays && !updated ? [blankKid(0)] : []);
  const [agreed, setAgreed] = useState(false);
  const [guardian, setGuardian] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const nextKidId = useRef(1);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const oldKids = kidsNow(old);
  const grown = old.turned18 ?? [];
  const kidCount = oldKids.length + added.length;
  const withKids = kidCount > 0;
  const total = kidCount + (playing ? 1 : 0);

  function go(next: Step) {
    setErrors({});
    setStep(next);
  }

  function show(found: Errors) {
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) document.getElementById(first)?.focus();
  }

  function clear(id: string) {
    setErrors((list) => ({ ...list, [id]: "" }));
  }

  /** Changing who is covered always means agreeing again. */
  function coverageChanged() {
    setAgreed(false);
    setGuardian(false);
  }

  function pickSigner(copy: SignedCopy) {
    coverageChanged();
    setOld(copy);
    setPlaying(copy.signerPlays);
    setAdded(copy.signerPlays && !updated ? [blankKid(nextKidId.current++)] : []);
    go(updated ? "sign" : "people");
  }

  function setSignerPlaying(next: boolean) {
    coverageChanged();
    setErrors({});
    setPlaying(next);
  }

  function addKid() {
    coverageChanged();
    clear("nobody");
    setAdded((list) => [...list, blankKid(nextKidId.current++)]);
  }

  function setKid(id: number, change: Partial<Kid>) {
    if (!("handle" in change)) coverageChanged();
    for (const field of Object.keys(change)) clear(`kid-${id}-${field}`);
    setAdded((list) => list.map((k) => (k.id === id ? { ...k, ...change } : k)));
  }

  function removeKid(id: number) {
    coverageChanged();
    setErrors({});
    setAdded((list) => list.filter((k) => k.id !== id));
  }

  function checkAdded(): Errors {
    if (added.length > 0) {
      const found = checkKids(added, here, [old.signer, ...oldKids]);
      for (const k of added) if (grown.includes(shortName(k))) found[`kid-${k.id}-first`] = `${shortName(k)} is 18 now and has to sign their own waiver.`;
      return found;
    }
    return playing === old.signerPlays && !updated ? { nobody: "Add whoever's missing, or go back." } : {};
  }

  function peopleNext() {
    const found = checkAdded();
    if (Object.keys(found).length > 0) return show(found);
    go("sign");
  }

  /** One id for each earlier copy, so a second tap or a retry can't save the new one twice. */
  const ids = useRef(new Map<string, string>());

  async function submit() {
    if (Object.keys(checkAdded()).length > 0) return go("people");
    const found = checkBoxes(agreed, withKids, guardian);
    if (Object.keys(found).length > 0) return show(found);
    if (!ids.current.has(old.id)) ids.current.set(old.id, crypto.randomUUID());
    setSaving(true);
    setProblem("");
    const wrong = await onDone({ id: ids.current.get(old.id)!, version: WAIVER_VERSION, replaces: old.id, playing, added, agreed, guardian });
    if (!wrong) return;
    setSaving(false);
    setProblem(wrong.message);
  }

  const whoSigns = (
    <p className="mt-3 text-[#ECECEC]">
      {SAY.youAre(old.signer)} Not you? <button type="button" className={linkBtnCls} onClick={onNew}>Start a new waiver</button>
    </p>
  );

  return (
    <>
      {step === "signer" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Who are you?</h1>
          <p className="mt-3 text-[#ECECEC]">Every adult signs their own waiver. Tap your name to {updated ? "sign yours" : "add to yours"}.</p>
          <div className="mt-6 space-y-3">
            {copies.map((c) => <button key={c.id} type="button" className={primaryCls} onClick={() => pickSigner(c)}>{c.signer}</button>)}
            <button type="button" className={ghostCls} onClick={onNew}>Someone else, start a new waiver</button>
            <button type="button" className={ghostCls} onClick={onBack}>Back</button>
          </div>
        </>
      )}

      {step === "people" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{updated ? SAY.who : SAY.missing}</h1>
          {whoSigns}
          <form noValidate className="mt-4 space-y-5" onSubmit={(e) => { e.preventDefault(); peopleNext(); }}>
            <section className={cardCls}>
              <h2 className="text-lg font-semibold text-white">{SAY.already}</h2>
              <ul className="mt-2 space-y-1 text-lg text-white">
                {old.signerPlays && <li>{old.signer} <span className="text-base text-gray-300">(you)</span></li>}
                {oldKids.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
              {grown.map((n) => <p key={n} className="mt-2 text-[#ECECEC]">{SAY.grown(n)}</p>)}
            </section>

            {!old.signerPlays && !playing && (
              // Nothing else to fill in, so this goes straight to the waiver.
              <button type="button" className={primaryCls} onClick={() => { setSignerPlaying(true); if (added.length === 0) go("sign"); }}>I&apos;m playing too</button>
            )}
            {!old.signerPlays && playing && (
              <p className={`${cardCls} flex items-center justify-between text-lg text-white`}>
                <span>{old.signer} <span className="text-base text-gray-300">(you, now playing)</span></span>
                <button type="button" className={linkBtnCls} onClick={() => setSignerPlaying(false)}>Take off</button>
              </p>
            )}

            {added.length > 0 && <AgeBanner here={here} />}
            {added.map((k, i) => (
              <KidCard key={k.id} kid={k} title={SAY.newKid(i + 1, added.length)} errors={errors} onChange={(change) => setKid(k.id, change)}
                onRemove={added.length > 1 || !old.signerPlays || updated || k.first || k.dob ? () => removeKid(k.id) : undefined} />
            ))}
            <button type="button" className={ghostCls} onClick={addKid}>{added.length > 0 ? "Add another kid" : "Add a kid"}</button>
            <p className="text-[#ECECEC]">{SAY.otherAdult}</p>
            <ErrorText id="nobody-error">{errors["nobody"]}</ErrorText>
            {(updated || added.length > 0 || playing !== old.signerPlays) && <button className={primaryCls}>Continue</button>}
            <button type="button" className={ghostCls} onClick={onBack}>Back</button>
          </form>
        </>
      )}

      {step === "sign" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{SAY.agree}</h1>
          {updated && whoSigns}
          <form noValidate className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <WaiverAndBoxes withKids={withKids} agreed={agreed} guardian={guardian} errors={errors}
              onAgree={(v) => { clear("agree"); setAgreed(v); }} onGuardian={(v) => { clear("guardian"); setGuardian(v); }} />
            <section className="rounded-xl border-2 border-green-400/70 bg-[#1A2129] p-4">
              <h2 className="text-lg font-semibold text-white">{SAY.checkCount(total)}</h2>
              <ul className="mt-2 space-y-1 text-lg text-white">
                {playing && <li>{old.signer} <span className="text-base text-gray-300">(you{old.signerPlays ? "" : ", new"})</span></li>}
                {oldKids.map((n, i) => <li key={i}>{n}</li>)}
                {added.map((k) => <li key={k.id}>{k.first.trim()} {k.last.trim()} <span className="text-base text-gray-300">(age {ageOn(k.dob)}, new)</span></li>)}
              </ul>
              {!playing && <p className="mt-2 text-[#ECECEC]"><strong className="text-white">Not covered: {old.signer}</strong> (you)</p>}
              {grown.map((n) => <p key={n} className="mt-2 text-[#ECECEC]"><strong className="text-white">Not on this waiver: {n}</strong> (18 now, signs their own)</p>)}
              <button type="button" className={linkBtnCls} onClick={() => go("people")}>Change who&apos;s playing</button>
            </section>
            <ErrorText id="save-problem">{problem}</ErrorText>
            <button className={primaryCls} disabled={saving}>{saving ? "Saving your waiver" : "Submit waiver"}</button>
            <button type="button" className={ghostCls} disabled={saving} onClick={() => (updated ? onBack() : go("people"))}>Back</button>
          </form>
        </>
      )}
    </>
  );
}

function blankKid(id: number): Kid {
  return { id, first: "", last: "", dob: "" };
}
