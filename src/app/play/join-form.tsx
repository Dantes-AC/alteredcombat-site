"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Minus, Plus } from "lucide-react";
import { checkJoin, MAX_PLAYERS, type ConsentSource, type FieldErrors, type WaiverPlayer } from "@/lib/line/join";
import { formatPhone } from "@/lib/line/phone";
import { CONSENT_FINE_PRINT, CONSENT_LEAD } from "@/lib/line/wording";
import type { Place } from "@/lib/line/store";
import { joinLine, type JoinAs } from "./actions";
import { ErrorText, ghostCls, headingCls, inputCls, labelCls, PhoneField, primaryCls } from "./parts";

const stepCls =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-white/20 text-[#41C8F5] hover:bg-white/5 disabled:opacity-40";

function LegalLinks() {
  const cls = "text-[#41C8F5] underline underline-offset-2 hover:text-[#6fd6f8]";
  return (
    <p className="flex gap-5 text-sm">
      <Link href="/terms-of-service" target="_blank" className={cls}>Terms of Service</Link>
      <Link href="/privacy-policy" target="_blank" className={cls}>Privacy Policy</Link>
    </p>
  );
}

export default function JoinForm({ player, eventCode, as, host, onNeedsWaiver, onPlace, onBack }: {
  player: WaiverPlayer; eventCode: string; as: JoinAs; /** Whose group it is, when a friend's link brought them here. */ host: string | null;
  onNeedsWaiver: () => void; onPlace: (place: Place) => void; onBack: () => void;
}) {
  const [firstName, setFirstName] = useState(player.firstName);
  const [lastInitial, setLastInitial] = useState(player.lastInitial);
  const most = Math.min(MAX_PLAYERS, player.covers);
  const [players, setPlayers] = useState(most);
  const [mobile, setMobile] = useState(formatPhone(player.mobile));
  const [wantsTexts, setWantsTexts] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failed, setFailed] = useState("");
  const [pending, setPending] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const noticeRef = useRef<HTMLDialogElement>(null);
  const noticeHeadingRef = useRef<HTMLHeadingElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  function showErrors(next: FieldErrors) {
    setErrors(next);
    const first = (["firstName", "lastInitial", "players", "mobile"] as const).find((k) => next[k]);
    if (first) (formRef.current?.elements.namedItem(first) as HTMLInputElement | null)?.focus();
  }

  async function join(consent: ConsentSource) {
    setPending(true);
    setFailed("");
    try {
      const result = await joinLine({ waiverIds: player.waiverIds, firstName, lastInitial, players, mobile, covers: player.covers, consent }, eventCode, as);
      noticeRef.current?.close();
      if (result.ok) onPlace(result.place);
      else if ("already" in result) onPlace(result.already);
      else if ("needsWaiver" in result) onNeedsWaiver();
      else if ("errors" in result) showErrors(result.errors);
      else setFailed(result.message);
    } catch {
      noticeRef.current?.close();
      setFailed("That didn't go through. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = checkJoin({ firstName, lastInitial, players, mobile, covers: player.covers });
    if (Object.keys(found).length > 0) return showErrors(found);
    setErrors({});
    if (wantsTexts) return void join("box");
    noticeRef.current?.showModal();
    // Start on the words, not on the yes button, so a stray Enter can't opt anyone in.
    noticeHeadingRef.current?.focus();
  }

  return (
    <>
      {as.how === "alone" ? (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Skip the wait. We&apos;ll text you when you&apos;re up.</h1>
          <p className="mt-3 text-[#ECECEC]">
            Join the laser tag line, then go enjoy the show. Get a text when your turn is close, or watch the board at our booth.
          </p>
        </>
      ) : (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{as.how === "start" ? <>Start your party.</> : <>Join {host}&apos;s party.</>}</h1>
          <p className="mt-3 text-[#ECECEC]">
            {as.how === "start"
              ? <>Add yourself first. Then you&apos;ll get a QR code your friends can scan. A party can have up to {MAX_PLAYERS} players.</>
              : <>You&apos;ll all be called for the same game.</>}
          </p>
        </>
      )}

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
              aria-invalid={!!errors.players} aria-describedby="players-error players-help" />
            <button type="button" className={stepCls} aria-label="One more player" disabled={players >= most}
              onClick={() => setPlayers((n) => Math.min(most, n + 1))}>
              <Plus className="h-5 w-5" />
            </button>
          </div>
          <ErrorText id="players-error">{errors.players}</ErrorText>
          <p id="players-help" className="mt-1 text-sm text-gray-300">
            Your waiver covers {most}. {most > 1 && "Playing with fewer? Lower the number. "}Anyone else needs a waiver first.
          </p>
        </div>

        <div>
          <PhoneField id="mobile" value={mobile} onChange={setMobile} error={errors.mobile} describedBy="mobile-help" />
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
          <p role="alert" className="text-sm text-[#FF8A8A]">{failed}</p>
        )}
        <button className={primaryCls} disabled={pending}>{as.how === "alone" ? "Join the line" : as.how === "start" ? "Start the party" : "Join the party"}</button>
      </form>
      <button type="button" className="mt-4 min-h-11 text-base text-[#41C8F5] underline underline-offset-2" onClick={onBack}>Back</button>

      <dialog ref={noticeRef} aria-labelledby="notice-heading"
        className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-[#0B0F14] p-0 text-[#ECECEC]">
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-5 px-5 py-8">
          <h2 id="notice-heading" ref={noticeHeadingRef} tabIndex={-1} className={headingCls}>No texts, no heads-up.</h2>
          <p className="text-lg">
            No texts means we can&apos;t text you when it&apos;s your turn. You&apos;ll have to watch the board at our booth.
            If you miss your turn, you lose your spot.
          </p>
          <div className="mt-2">
            <button type="button" className={primaryCls} disabled={pending} onClick={() => {
              setWantsTexts(true);
              void join("notice");
            }}>
              Text me when I&apos;m up
            </button>
            {/* This button is a yes to texts, so the full consent wording sits right under it. */}
            <p className="mt-6 text-sm leading-relaxed text-gray-200">{CONSENT_LEAD} {CONSENT_FINE_PRINT}</p>
            <div className="mt-3"><LegalLinks /></div>
          </div>
          <button type="button" className={ghostCls} disabled={pending} onClick={() => join(null)}>
            No texts, I&apos;ll watch the line myself
          </button>
        </div>
      </dialog>
    </>
  );
}
