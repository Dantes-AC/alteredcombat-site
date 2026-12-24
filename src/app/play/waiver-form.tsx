"use client";

import { useEffect, useRef, useState } from "react";
import { Smile, User, Users, type LucideIcon } from "lucide-react";
import {
  checkPeople, covered, EVENT, formatDob, type Acceptance, type Adult, type Covered, type Errors, type Kid, type Mode,
} from "@/lib/waiver/waiver";
import { WAIVER_TEXT, WAIVER_VERSION } from "@/lib/waiver/wording";
import { cardCls, CheckRow, ErrorText, ghostCls, headingCls, linkBtnCls, PhoneField, PreviewNote, primaryCls, TextField } from "./parts";

type Step = "who" | "people" | "agree" | "check";
const STEPS: Step[] = ["who", "people", "agree", "check"];

const BLOCKS: { mode: Mode; Icon: LucideIcon; title: string; text: string }[] = [
  { mode: "self", Icon: User, title: "Just me", text: "I'm 18 or older, signing for myself." },
  { mode: "both", Icon: Users, title: "Me and my kids", text: "We're all playing." },
  { mode: "kids", Icon: Smile, title: "Just my kids", text: "I'm not playing." },
];

/** Nothing typed here leaves the phone on the preview: the checks run in the page and nothing is sent or saved. */
export default function WaiverForm({ mobile, onDone }: { mobile: string; onDone: (people: Covered[], adult: Adult, acceptance: Acceptance) => void }) {
  const [step, setStep] = useState<Step>("who");
  const [mode, setMode] = useState<Mode>("self");
  const [adult, setAdult] = useState<Adult>({ first: "", last: "", mobile, email: "" });
  const [kids, setKids] = useState<Kid[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [guardian, setGuardian] = useState(false);
  const [offers, setOffers] = useState(false);
  const [onlyMe, setOnlyMe] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const nextKidId = useRef(1);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const withKids = mode !== "self";
  const people = covered(mode, adult, kids);

  function go(next: Step) {
    setErrors({});
    setStep(next);
  }

  function show(found: Errors) {
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) document.getElementById(first)?.focus();
  }

  /** An error goes away as soon as its box changes. */
  function clear(id: string) {
    setErrors((list) => ({ ...list, [id]: "" }));
  }

  function editAdult(change: Partial<Adult>) {
    for (const field of Object.keys(change)) clear(`adult-${field}`);
    setAdult({ ...adult, ...change });
  }

  function newKid(): Kid {
    return { id: nextKidId.current++, first: "", last: adult.last.trim(), dob: "" };
  }

  /** Changing who is covered always means agreeing again. */
  function coverageChanged() {
    setAgreed(false);
    setGuardian(false);
    setOnlyMe(false);
  }

  function pick(next: Mode) {
    if (next !== mode) coverageChanged();
    setMode(next);
    if (next !== "self" && kids.length === 0) setKids([newKid()]);
    go("people");
  }

  function setKid(id: number, change: Partial<Kid>) {
    coverageChanged();
    for (const field of Object.keys(change)) clear(`kid-${id}-${field}`);
    setKids((list) => list.map((k) => (k.id === id ? { ...k, ...change } : k)));
  }

  function addKid() {
    coverageChanged();
    setKids((list) => [...list, newKid()]);
  }

  function removeKid(id: number) {
    coverageChanged();
    setErrors({});
    setKids((list) => {
      const left = list.filter((k) => k.id !== id);
      return left.length > 0 ? left : [newKid()];
    });
  }

  function peopleNext() {
    const found = checkPeople(mode, adult, kids);
    if (Object.keys(found).length > 0) return show(found);
    go("agree");
  }

  function agreeNext() {
    const found: Errors = {};
    if (!agreed) found["agree"] = "Check the box to agree to the waiver.";
    if (withKids && !guardian) found["guardian"] = "Confirm you're the parent or legal guardian of every kid listed.";
    if (Object.keys(found).length > 0) return show(found);
    go("check");
  }

  function submit() {
    if (mode === "self" && !onlyMe) return show({ "only-me": "Check this box, or add your kids." });
    // Last stop: nobody gets through with a kid missing a name, whatever happened on the way here.
    if (Object.keys(checkPeople(mode, adult, kids)).length > 0) return go("people");
    if (!agreed || (withKids && !guardian)) return go("agree");
    onDone(people, adult, { version: WAIVER_VERSION, at: new Date().toISOString(), offers });
  }

  return (
    <>
      <p className="mb-2 text-sm text-gray-300">Waiver, step {STEPS.indexOf(step) + 1} of {STEPS.length}</p>

      {step === "who" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Who&apos;s playing?</h1>
          <p className="mt-3 text-[#ECECEC]">Tap one. This decides who your waiver covers.</p>
          <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
            {BLOCKS.map(({ mode: m, Icon, title, text }) => (
              <button key={m} type="button" onClick={() => pick(m)}
                className="flex min-h-44 flex-col items-center gap-2 rounded-xl border-2 border-[#41C8F5]/60 bg-[#1A2129] px-2 py-4 text-center hover:border-[#41C8F5] hover:bg-[#41C8F5]/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <Icon aria-hidden className="h-9 w-9 shrink-0 text-[#41C8F5]" />
                <span className="text-lg font-bold leading-tight text-white">{title}</span>
                <span className="text-sm leading-snug text-gray-200">{text}</span>
              </button>
            ))}
          </div>
          <AgeBanner />
        </>
      )}

      {step === "people" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>
            {mode === "self" ? "Just you" : mode === "both" ? "You and your kids" : "Just your kids"}
          </h1>
          <button type="button" className={linkBtnCls} onClick={() => go("who")}>Change who&apos;s playing</button>
          <form noValidate className="mt-4 space-y-5" onSubmit={(e) => { e.preventDefault(); peopleNext(); }}>
            <section className={`${cardCls} space-y-4`}>
              <h2 className="text-lg font-semibold text-white">{mode === "kids" ? "You, the parent or guardian (not playing)" : "You"}</h2>
              <div className="grid grid-cols-2 gap-3">
                <TextField id="adult-first" label="First name" autoComplete="given-name" maxLength={40} value={adult.first}
                  onChange={(v) => editAdult({ first: v })} error={errors["adult-first"]} />
                <TextField id="adult-last" label="Last name" autoComplete="family-name" maxLength={40} value={adult.last}
                  onChange={(v) => editAdult({ last: v })} error={errors["adult-last"]} />
              </div>
              <PhoneField id="adult-mobile" value={adult.mobile} onChange={(v) => editAdult({ mobile: v })} error={errors["adult-mobile"]} />
              <TextField id="adult-email" label="Email, for your copy" type="email" inputMode="email" autoComplete="email" value={adult.email}
                onChange={(v) => editAdult({ email: v })} error={errors["adult-email"]} />
              <PreviewNote>
                Preview only:{" "}
                <button type="button" className="text-[#41C8F5] underline"
                  onClick={() => { setErrors({}); setAdult({ first: "Riley", last: "Morgan", mobile: adult.mobile || "(602) 555-0187", email: "riley@example.com" }); setKids((l) => l.map((k) => (k.last ? k : { ...k, last: "Morgan" }))); }}>
                  fill in a made-up adult
                </button>
              </PreviewNote>
            </section>

            {withKids && (
              <section className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold text-white">Every kid who&apos;s playing</h2>
                  <p className="text-[#ECECEC]">A kid who isn&apos;t listed here isn&apos;t covered.</p>
                </div>
                <AgeBanner />
                <ErrorText id="kids-error">{errors["kids"]}</ErrorText>
                {kids.map((k, i) => (
                  <fieldset key={k.id} className={`${cardCls} space-y-4`}>
                    <legend className="sr-only">Kid {i + 1}</legend>
                    <div className="flex items-center justify-between">
                      <p aria-hidden className="font-semibold text-white">Kid {i + 1}</p>
                      {(kids.length > 1 || k.first || k.dob) && (
                        <button type="button" className={linkBtnCls} onClick={() => removeKid(k.id)}>Take off</button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <TextField id={`kid-${k.id}-first`} label="First name" autoComplete="off" maxLength={40} value={k.first}
                        onChange={(v) => setKid(k.id, { first: v })} error={errors[`kid-${k.id}-first`]} />
                      <TextField id={`kid-${k.id}-last`} label="Last name" autoComplete="off" maxLength={40} value={k.last}
                        onChange={(v) => setKid(k.id, { last: v })} error={errors[`kid-${k.id}-last`]} />
                    </div>
                    <TextField id={`kid-${k.id}-dob`} label="Birth date" inputMode="numeric" autoComplete="off" placeholder="MM/DD/YYYY"
                      value={k.dob} onChange={(v) => setKid(k.id, { dob: formatDob(v) })} error={errors[`kid-${k.id}-dob`]} />
                  </fieldset>
                ))}
                <button type="button" className={ghostCls} onClick={addKid}>Add another kid</button>
              </section>
            )}
            <button className={primaryCls}>Continue</button>
          </form>
        </>
      )}

      {step === "agree" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Read and agree</h1>
          <form noValidate className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); agreeNext(); }}>
            <div role="region" aria-label="Participant Waiver" tabIndex={0}
              className="max-h-80 space-y-3 overflow-y-auto rounded-xl border border-white/25 bg-[#1A2129] p-4 text-base leading-relaxed text-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#41C8F5]">
              {WAIVER_TEXT.map(({ kind, text }, i) =>
                kind === "h2" ? <h2 key={i} className="text-lg font-bold text-white">{text}</h2>
                : kind === "h3" ? <h3 key={i} className="pt-2 font-bold text-white">{text}</h3>
                : <p key={i} className={kind === "strong" ? "font-bold text-white" : undefined}>{text}</p>)}
            </div>
            <p className="text-sm text-gray-300">Scroll in the box to read all 9 sections. Version: {WAIVER_VERSION}.</p>
            <CheckRow id="agree" checked={agreed} onChange={(v) => { clear("agree"); setAgreed(v); }} error={errors["agree"]}>
              I have read and agree to the Participant Waiver. I understand that by checking this box, I am giving up certain legal rights,
              including the right to sue, and I agree to be bound by its terms.
            </CheckRow>
            {withKids && (
              <CheckRow id="guardian" checked={guardian} onChange={(v) => { clear("guardian"); setGuardian(v); }} error={errors["guardian"]}>
                I am the parent or legal guardian of every child listed, and I am signing on their behalf.
              </CheckRow>
            )}
            <div className="space-y-2 border-t border-white/15 pt-4">
              <p className="text-sm font-semibold text-gray-300">Optional</p>
              <CheckRow id="offers" checked={offers} onChange={setOffers}>
                I would like to receive updates on offers, promotions, and events from Altered Combat.
              </CheckRow>
            </div>
            <button className={primaryCls}>Continue</button>
            <button type="button" className={ghostCls} onClick={() => go("people")}>Back</button>
          </form>
        </>
      )}

      {step === "check" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Check who&apos;s covered</h1>
          <div className="mt-5 space-y-4">
            <section className="rounded-xl border-2 border-green-400/70 bg-[#1A2129] p-4">
              <h2 className="text-lg font-semibold text-white">This waiver covers {people.length} {people.length === 1 ? "player" : "players"}:</h2>
              <ul id="covered-list" className="mt-2 space-y-1 text-lg text-white">
                {people.map((p, i) => <li key={i}>{p.first} {p.last} <span className="text-base text-gray-300">({p.note})</span></li>)}
              </ul>
              {withKids && <button type="button" className={linkBtnCls} onClick={() => { addKid(); go("people"); }}>Add another kid</button>}
            </section>
            {mode === "self" && (
              <section className="space-y-3 rounded-xl border-2 border-[#FF6B6B]/80 bg-[#1A2129] p-4">
                <h2 className="text-lg font-semibold text-white">No kids are covered by this waiver.</h2>
                <p className="text-[#ECECEC]">If your kids are playing, add them now. Signing for yourself doesn&apos;t cover them.</p>
                <button type="button" className={ghostCls} onClick={() => pick("both")}>Add my kids</button>
                <CheckRow id="only-me" checked={onlyMe} onChange={(v) => { clear("only-me"); setOnlyMe(v); }} error={errors["only-me"]}>
                  I understand this waiver covers only me and no children.
                </CheckRow>
              </section>
            )}
            {mode === "kids" && (
              <section className="space-y-3 rounded-xl border-2 border-[#FF6B6B]/80 bg-[#1A2129] p-4">
                <h2 className="text-lg font-semibold text-white">Not covered: {adult.first} {adult.last} (you).</h2>
                <p className="text-[#ECECEC]">You picked just your kids. If you&apos;re playing too, add yourself.</p>
                <button type="button" className={ghostCls} onClick={() => { coverageChanged(); setMode("both"); go("agree"); }}>Add me as a player</button>
              </section>
            )}
            <button type="button" className={primaryCls} onClick={submit}>Submit waiver</button>
            <button type="button" className={ghostCls} onClick={() => go("agree")}>Back</button>
          </div>
        </>
      )}
    </>
  );
}

function AgeBanner() {
  return (
    <p className="mt-5 rounded-lg border-2 border-[#FF6B6B] bg-[#D62828]/15 px-3 py-2 text-white">
      <strong className="block text-lg">Minimum age for {EVENT.activity}: {EVENT.minAge} years old</strong>
      No exceptions.
    </p>
  );
}
