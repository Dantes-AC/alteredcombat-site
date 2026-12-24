"use client";

import { useEffect, useRef, useState } from "react";
import { Smile, User, Users, type LucideIcon } from "lucide-react";
import {
  checkBoxes, checkPeople, covered, type Adult, type Errors, type Kid, type Mode,
} from "@/lib/waiver/waiver";
import { WAIVER_VERSION } from "@/lib/waiver/wording";
import type { NewWaiver } from "@/lib/waiver/store/store";
import { cardCls, CheckRow, ErrorText, ghostCls, headingCls, linkBtnCls, PhoneField, PreviewNote, primaryCls, TextField } from "./parts";
import { AgeBanner, KidCard, WaiverAndBoxes } from "./waiver-parts";

type Step = "who" | "people" | "agree" | "check";
const STEPS: Step[] = ["who", "people", "agree", "check"];

const BLOCKS: { mode: Mode; Icon: LucideIcon; title: string; text: string }[] = [
  { mode: "self", Icon: User, title: "Just me", text: "I'm 18 or older, signing for myself." },
  { mode: "both", Icon: Users, title: "Me and my kids", text: "We're all playing." },
  { mode: "kids", Icon: Smile, title: "Just my kids", text: "I'm not playing." },
];

/** Checks everything in the page as it goes. Nothing leaves the phone until "Submit waiver", and the server checks it all again. */
export default function WaiverForm({ mobile, ownFor, onDone, onBack }: {
  mobile: string;
  /** First name of someone who has turned 18 and is here to sign their own, so it opens on just them. */
  ownFor?: string;
  /** Saves it. Hands back what went wrong, or nothing once it's saved and the page has moved on. */
  onDone: (waiver: NewWaiver) => Promise<{ errors?: Errors; message: string } | undefined>;
  onBack?: () => void;
}) {
  const [step, setStep] = useState<Step>(ownFor ? "people" : "who");
  const [mode, setMode] = useState<Mode>("self");
  const [adult, setAdult] = useState<Adult>({ first: ownFor ?? "", last: "", mobile, email: "" });
  const [kids, setKids] = useState<Kid[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [guardian, setGuardian] = useState(false);
  const [offers, setOffers] = useState(false);
  const [onlyMe, setOnlyMe] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  /** One id for this waiver, so a second tap or a retry can't save it twice. */
  const [id] = useState(() => crypto.randomUUID());
  const nextKidId = useRef(1);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const withKids = mode !== "self";
  const steps = ownFor ? STEPS.slice(1) : STEPS;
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
    const found = checkBoxes(agreed, withKids, guardian);
    if (Object.keys(found).length > 0) return show(found);
    go("check");
  }

  async function submit() {
    if (mode === "self" && !onlyMe) return show({ "only-me": "Check this box, or add your kids." });
    // Last stop: nobody gets through with a kid missing a name, whatever happened on the way here.
    if (Object.keys(checkPeople(mode, adult, kids)).length > 0) return go("people");
    if (!agreed || (withKids && !guardian)) return go("agree");
    setSaving(true);
    setProblem("");
    const wrong = await onDone({ id, version: WAIVER_VERSION, mode, adult, kids: withKids ? kids : [], agreed, guardian, offers });
    if (!wrong) return;
    setSaving(false);
    setProblem(wrong.message);
  }

  return (
    <>
      <p className="mb-2 text-sm text-gray-300">Waiver, step {steps.indexOf(step) + 1} of {steps.length}</p>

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
          {!ownFor && <button type="button" className={linkBtnCls} onClick={() => go("who")}>Change who&apos;s playing</button>}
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
                  onClick={() => { setErrors({}); setAdult({ first: ownFor ?? "Riley", last: "Morgan", mobile: adult.mobile || "(602) 555-0187", email: "player@example.com" }); setKids((l) => l.map((k) => (k.last ? k : { ...k, last: "Morgan" }))); }}>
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
                  <KidCard key={k.id} kid={k} title={`Kid ${i + 1}`} errors={errors} onChange={(change) => setKid(k.id, change)}
                    onRemove={kids.length > 1 || k.first || k.dob ? () => removeKid(k.id) : undefined} />
                ))}
                <button type="button" className={ghostCls} onClick={addKid}>Add another kid</button>
              </section>
            )}
            <button className={primaryCls}>Continue</button>
            {onBack && <button type="button" className={ghostCls} onClick={onBack}>Back</button>}
          </form>
        </>
      )}

      {step === "agree" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Read and agree</h1>
          <form noValidate className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); agreeNext(); }}>
            <WaiverAndBoxes withKids={withKids} agreed={agreed} guardian={guardian} errors={errors}
              onAgree={(v) => { clear("agree"); setAgreed(v); }} onGuardian={(v) => { clear("guardian"); setGuardian(v); }} />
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
            <ErrorText id="save-problem">{problem}</ErrorText>
            <button type="button" className={primaryCls} disabled={saving} onClick={submit}>{saving ? "Saving your waiver" : "Submit waiver"}</button>
            <button type="button" className={ghostCls} disabled={saving} onClick={() => go("agree")}>Back</button>
          </div>
        </>
      )}
    </>
  );
}
