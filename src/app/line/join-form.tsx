"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Minus, Plus } from "lucide-react";
import { checkJoin, MAX_PLAYERS, type ConsentSource, type FieldErrors, type WaiverPlayer } from "@/lib/line/join";
import { formatPhone } from "@/lib/line/phone";
import { CONSENT_FINE_PRINT, CONSENT_LEAD } from "@/lib/line/wording";
import { joinLine, type LineEntry } from "./actions";

const inputCls =
  "w-full rounded-lg border border-white/20 bg-[#0B0F14] px-3 py-3 text-base text-white placeholder:text-gray-500 focus:border-[#41C8F5] focus:outline-none focus:ring-1 focus:ring-[#41C8F5] aria-[invalid=true]:border-[#FF6B6B]";
const labelCls = "mb-1 block text-sm font-medium text-[#ECECEC]";
const primaryCls =
  "inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-[#41C8F5] px-5 py-3 text-lg font-bold text-[#0B0F14] hover:bg-[#6fd6f8] disabled:opacity-60";
const ghostCls =
  "inline-flex min-h-12 w-full items-center justify-center rounded-lg border border-[#41C8F5]/70 px-5 py-3 text-lg font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10 disabled:opacity-60";
const stepCls =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-white/20 text-[#41C8F5] hover:bg-white/5 disabled:opacity-40";
const headingCls = "font-[family-name:var(--font-teko)] text-4xl font-semibold leading-none text-white focus:outline-none sm:text-5xl";

function LegalLinks() {
  const cls = "text-[#41C8F5] underline underline-offset-2 hover:text-[#6fd6f8]";
  return (
    <p className="flex gap-5 text-sm">
      <Link href="/terms-of-service" target="_blank" className={cls}>Terms of Service</Link>
      <Link href="/privacy-policy" target="_blank" className={cls}>Privacy Policy</Link>
    </p>
  );
}

function ErrorText({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return <p id={id} role="alert" className="mt-1 text-sm text-[#FF8A8A]">{children}</p>;
}

export default function JoinForm({ player }: { player?: WaiverPlayer }) {
  const [firstName, setFirstName] = useState(player?.firstName ?? "");
  const [lastInitial, setLastInitial] = useState(player?.lastInitial ?? "");
  const [players, setPlayers] = useState(1);
  const [mobile, setMobile] = useState(formatPhone(player?.mobile ?? ""));
  const [wantsTexts, setWantsTexts] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const [entry, setEntry] = useState<LineEntry | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const noticeRef = useRef<HTMLDialogElement>(null);
  const noticeHeadingRef = useRef<HTMLHeadingElement>(null);
  const doneHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!entry) return;
    window.scrollTo(0, 0);
    doneHeadingRef.current?.focus({ preventScroll: true });
  }, [entry]);

  function showErrors(next: FieldErrors) {
    setErrors(next);
    const first = (["firstName", "lastInitial", "players", "mobile"] as const).find((k) => next[k]);
    if (first) (formRef.current?.elements.namedItem(first) as HTMLInputElement | null)?.focus();
  }

  async function join(consent: ConsentSource) {
    setPending(true);
    setFailed(false);
    try {
      const result = await joinLine({ firstName, lastInitial, players, mobile, consent });
      noticeRef.current?.close();
      if (result.ok) setEntry(result.entry);
      else showErrors(result.errors);
    } catch {
      noticeRef.current?.close();
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = checkJoin({ firstName, lastInitial, players, mobile, consent: null });
    if (Object.keys(found).length > 0) return showErrors(found);
    setErrors({});
    if (wantsTexts) return void join("box");
    noticeRef.current?.showModal();
    // Start on the words, not on the yes button, so a stray Enter can't opt anyone in.
    noticeHeadingRef.current?.focus();
  }

  if (entry) return <Joined entry={entry} headingRef={doneHeadingRef} />;

  return (
    <>
      <PreviewNote>Preview with a made-up player. Nothing is saved, and no texts go out.</PreviewNote>
      <h1 className={headingCls}>Skip the wait. We&apos;ll text you when you&apos;re up.</h1>
      <p className="mt-3 text-[#ECECEC]">
        Join the laser tag line, then go enjoy the show. Get a text when your turn is close, or watch the board at our booth.
      </p>

      <form ref={formRef} onSubmit={onSubmit} noValidate className="mt-6 space-y-5 rounded-xl border border-white/10 bg-[#1A2129] p-4 sm:p-5">
        <div className="grid grid-cols-[1fr_6.5rem] gap-3">
          <div>
            <label htmlFor="firstName" className={labelCls}>First name</label>
            <input id="firstName" name="firstName" className={inputCls} autoComplete="given-name" maxLength={40}
              value={firstName} onChange={(e) => setFirstName(e.target.value)}
              aria-invalid={!!errors.firstName} aria-describedby="firstName-error" />
            <ErrorText id="firstName-error">{errors.firstName}</ErrorText>
          </div>
          <div>
            <label htmlFor="lastInitial" className={labelCls}>Last initial</label>
            <input id="lastInitial" name="lastInitial" className={inputCls} autoComplete="off" maxLength={1}
              value={lastInitial} onChange={(e) => setLastInitial(e.target.value.toUpperCase())}
              aria-invalid={!!errors.lastInitial} aria-describedby="lastInitial-error" />
            <ErrorText id="lastInitial-error">{errors.lastInitial}</ErrorText>
          </div>
        </div>

        <div>
          <label htmlFor="players" className={labelCls}>Number of players</label>
          <div className="flex items-center gap-3">
            <button type="button" className={stepCls} aria-label="One fewer player" disabled={players <= 1}
              onClick={() => setPlayers((n) => Math.max(1, n - 1))}>
              <Minus className="h-5 w-5" />
            </button>
            <input id="players" name="players" inputMode="numeric" autoComplete="off" maxLength={2}
              className={`${inputCls} max-w-20 text-center`} value={players || ""}
              onChange={(e) => setPlayers(Number(e.target.value.replace(/\D/g, "")))}
              aria-invalid={!!errors.players} aria-describedby="players-error" />
            <button type="button" className={stepCls} aria-label="One more player" disabled={players >= MAX_PLAYERS}
              onClick={() => setPlayers((n) => Math.min(MAX_PLAYERS, n + 1))}>
              <Plus className="h-5 w-5" />
            </button>
          </div>
          <ErrorText id="players-error">{errors.players}</ErrorText>
        </div>

        <div>
          <label htmlFor="mobile" className={labelCls}>Mobile number</label>
          <input id="mobile" name="mobile" type="tel" inputMode="tel" autoComplete="tel" className={inputCls}
            placeholder="(555) 555-5555" required value={mobile}
            onChange={(e) => {
              const next = e.target.value;
              const backspace = (e.nativeEvent as InputEvent).inputType === "deleteContentBackward";
              const count = (s: string) => s.replace(/\D/g, "").length;
              setMobile(formatPhone(next, backspace && next.length < mobile.length && count(next) === count(mobile)));
            }}
            aria-invalid={!!errors.mobile} aria-describedby="mobile-error mobile-help" />
          <ErrorText id="mobile-error">{errors.mobile}</ErrorText>
          <p id="mobile-help" className="mt-1 text-sm text-gray-300">An adult enters the number for players under 18.</p>
        </div>

        <div className="space-y-3">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/15 bg-[#0B0F14] p-3">
            <input type="checkbox" name="texts" checked={wantsTexts} onChange={(e) => setWantsTexts(e.target.checked)}
              className="mt-0.5 h-6 w-6 shrink-0 accent-[#41C8F5]" />
            <span className="text-sm leading-relaxed text-gray-200">
              <span className="text-base font-semibold text-white">{CONSENT_LEAD}</span> {CONSENT_FINE_PRINT}
            </span>
          </label>
          <LegalLinks />
        </div>

        {failed && (
          <p role="alert" className="text-sm text-[#FF8A8A]">That didn&apos;t go through. Check your connection and try again.</p>
        )}
        <button className={primaryCls} disabled={pending}>Join the line</button>
      </form>

      <dialog ref={noticeRef} aria-labelledby="notice-heading"
        className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-[#0B0F14] p-0 text-[#ECECEC]">
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-5 px-5 py-8">
          <h2 id="notice-heading" ref={noticeHeadingRef} tabIndex={-1} className={headingCls}>No texts, no heads-up.</h2>
          <p className="text-lg">
            No texts means we can&apos;t text you when it&apos;s your turn. You&apos;ll have to watch the board at our booth.
            If you miss your turn, you lose your spot.
          </p>
          <div className="space-y-3">
            <button type="button" className={primaryCls} disabled={pending} onClick={() => {
              setWantsTexts(true);
              void join("notice");
            }}>
              Text me when I&apos;m up
            </button>
            {/* This button is a yes to texts, so the full consent wording sits right under it. */}
            <p className="text-sm leading-relaxed text-gray-200">{CONSENT_LEAD} {CONSENT_FINE_PRINT}</p>
            <LegalLinks />
          </div>
          <button type="button" className={ghostCls} disabled={pending} onClick={() => join(null)}>
            No texts, I&apos;ll watch the line myself
          </button>
        </div>
      </dialog>
    </>
  );
}

function PreviewNote({ children }: { children: React.ReactNode }) {
  return <div className="mb-5 rounded-lg border border-dashed border-white/30 px-3 py-2 text-sm text-gray-300">{children}</div>;
}

function Joined({ entry, headingRef }: { entry: LineEntry; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const mobile = formatPhone(entry.mobile);
  const how = entry.texts.how === "box" ? "checked the box" : "pressed \"Text me when I'm up\"";
  return (
    <>
      <PreviewNote>
        <p className="font-semibold text-white">Preview only: what would be recorded</p>
        <p>{entry.name} Players: {entry.players}. Mobile: {mobile}.</p>
        <p data-testid="texts-record">
          {entry.texts.agreed ? `Texts: yes, ${how}. Wording version ${entry.texts.wordingVersion}.` : "Texts: no."}
        </p>
        <button type="button" className="mt-1 text-[#41C8F5] underline" onClick={() => window.location.reload()}>Try it again</button>
      </PreviewNote>
      <h1 ref={headingRef} tabIndex={-1} className={headingCls}>You&apos;re in line.</h1>
      <p className="mt-3 text-lg text-[#ECECEC]">
        {entry.texts.agreed
          ? `We'll text ${mobile} when your turn is close.`
          : "You won't get texts, so watch the board at our booth for your name."}
      </p>
      <dl className="mt-6 space-y-3">
        <div className="rounded-xl border border-[#41C8F5]/60 bg-[#1A2129] p-4">
          <dt className="font-[family-name:var(--font-teko)] text-2xl font-semibold leading-none text-[#41C8F5]">On-Deck</dt>
          <dd className="mt-1 text-[#ECECEC]">You&apos;re next. Stay close.</dd>
        </div>
        <div className="rounded-xl border border-green-400/60 bg-[#1A2129] p-4">
          <dt className="font-[family-name:var(--font-teko)] text-2xl font-semibold leading-none text-green-400">Ready-Up</dt>
          <dd className="mt-1 text-[#ECECEC]">You&apos;re up. Head to the laser tag check-in.</dd>
        </div>
      </dl>
    </>
  );
}
