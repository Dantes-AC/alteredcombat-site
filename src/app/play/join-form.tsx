"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { activation, canPlay, theQueue, whyNot, type Activation, type Limits } from "@/lib/line/activations";
import { checkHandles, checkJoin, type ConsentSource, type FieldErrors, type WaiverPlayer } from "@/lib/line/join";
import { formatPhone } from "@/lib/line/phone";
import { fitHeadsUp, HEADS_UPS, headsUpsFor, type HeadsUp, type Wait } from "@/lib/line/wait";
import { CONSENT_FINE_PRINT, CONSENT_LEAD } from "@/lib/line/wording";
import type { Place } from "@/lib/line/store";
import { tidyHandle } from "@/lib/waiver/handle";
import { joinLine, type JoinAs } from "./actions";
import { ErrorText, ghostCls, headingCls, labelCls, linkBtnCls, PhoneField, primaryCls } from "./parts";
import SidesPicker from "./sides-picker";
import type { Ask } from "@/lib/line/teams";
import { HandleField } from "./waiver-parts";

function LegalLinks() {
  const cls = "text-[#41C8F5] underline underline-offset-2 hover:text-[#6fd6f8]";
  return (
    <p className="flex gap-5 text-sm">
      <Link href="/terms-of-service" target="_blank" className={cls}>Terms of Service</Link>
      <Link href="/privacy-policy" target="_blank" className={cls}>Privacy Policy</Link>
    </p>
  );
}

export default function JoinForm({ player, eventCode, as, queue, several, limits, host, wait, onHandles, onNeedsWaiver, onPlace, onBack }: {
  player: WaiverPlayer; eventCode: string; as: JoinAs; /** Which queue this is for. */ queue: Activation; several: boolean; /** Who can't be in it, once that's in. */ limits: Limits;
  /** Whose group it is, when a friend's link brought them here. */ host: string | null;
  /** The estimated wait for one player, two, and so on, once it's in. */ wait: Wait[] | null;
  /** What people go by, once a change is on its way to being saved. */ onHandles: (typed: Record<string, string>) => void;
  onNeedsWaiver: () => void; onPlace: (place: Place) => void; onBack: () => void;
}) {
  const { kind, players: size, teams } = queue;
  /** Who they unchecked. Someone who can't be in this queue never counts, whatever is checked. */
  const [out, setOut] = useState<string[]>([]);
  const playing = player.players.map((p) => p.id).filter((id) => !out.includes(id) && canPlay(limits, id, kind));
  /** A family on one phone answers here. A party that's starting answers once everyone's on the list. */
  const asks = teams && as.how === "alone" && playing.length > 1;
  const [sides, setSides] = useState<Ask | null>(null);
  /** What everyone goes by, open for typing only after they ask. */
  const [handles, setHandles] = useState<Record<string, string> | null>(null);
  const [wrong, setWrong] = useState<Record<string, string>>({});
  const [mobile, setMobile] = useState(formatPhone(player.mobile));
  const [wantsTexts, setWantsTexts] = useState(false);
  const [early, setEarly] = useState<HeadsUp>(HEADS_UPS[0]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failed, setFailed] = useState("");
  const [pending, setPending] = useState(false);

  const noticeRef = useRef<HTMLDialogElement>(null);
  const noticeHeadingRef = useRef<HTMLHeadingElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  // Only times shorter than the wait for however many are playing. The server fits it again as they get in line.
  const minutes = wait?.[Math.min(Math.max(playing.length, 1), wait.length) - 1].minutes ?? 0;
  const choices = headsUpsFor(minutes);
  const headsUp = fitHeadsUp(early, minutes);

  /** What the board will call them, with the name on their waiver beside it when that's something else. */
  function shown(p: WaiverPlayer["players"][number]) {
    const handle = handles ? tidyHandle(handles[p.id]) : p.handle;
    return handle ? <>{handle} <span className="text-base font-normal text-gray-300">({p.name})</span></> : p.name;
  }

  const why = (id: string) => { const no = whyNot(limits, id, kind, several); return no && <span className="block text-sm text-[#FF8A8A]">{no}</span>; };

  function showErrors(next: FieldErrors) {
    setErrors(next);
    const first = (["playing", "sides", "mobile"] as const).find((k) => next[k]);
    if (first) document.getElementById(first)?.focus();
  }

  async function join(consent: ConsentSource) {
    setPending(true);
    setFailed("");
    try {
      const result = await joinLine({ waiverIds: player.waiverIds, playing, handles: handles ?? undefined, mobile, consent, headsUp, sides }, eventCode, as, kind);
      noticeRef.current?.close();
      if (handles) onHandles(handles);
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
    const found = checkJoin({ playing: playing.length, mobile }, size);
    if (asks && !sides && !found.playing) found.sides = "Pick one.";
    if (Object.keys(found).length > 0) return showErrors(found);
    const off = checkHandles(handles ?? {});
    setWrong(off);
    const first = player.players.findIndex((p) => off[p.id]);
    if (first >= 0) return document.getElementById(`handle-${first}`)?.focus();
    setErrors({});
    if (wantsTexts) return void join("box");
    noticeRef.current?.showModal();
    // Start on the words, not on the yes button, so a stray Enter can't opt anyone in.
    noticeHeadingRef.current?.focus();
  }

  return (
    <>
      {several && <p className="mb-1 text-lg font-semibold text-[#41C8F5]">{activation(kind).name} queue</p>}
      {as.how === "alone" ? (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Skip the wait. We&apos;ll text you when you&apos;re almost up.</h1>
          <p className="mt-3 text-[#ECECEC]">
            Join {theQueue(kind, several)}, then go enjoy the rest of the event. Get a text when your turn is close, or watch the board at the arena.
          </p>
        </>
      ) : (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{as.how === "start" ? <>Start your party.</> : <>Join {host}&apos;s party.</>}</h1>
          <p className="mt-3 text-[#ECECEC]">
            {as.how === "start"
              ? <>Add yourself first. Then you&apos;ll get a QR code your friends can scan. A party can have up to {size} players{several && ", all in one queue"}.</>
              : <>You&apos;ll all be called for the same game.</>}
          </p>
        </>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5 rounded-xl border border-white/10 bg-[#1A2129] p-4 sm:p-5">
        <fieldset aria-describedby="playing-error playing-help">
          <legend className={labelCls}>Who&apos;s playing?</legend>
          {player.players.length === 1 ? (
            <>
              <p className="break-words text-lg font-semibold text-white">{shown(player.players[0])}</p>
              {why(player.players[0].id)}
            </>
          ) : (
            <div className="space-y-2">
              {player.players.map((p, i) => {
                const can = canPlay(limits, p.id, kind);
                return (
                  <label key={p.id} className={`flex min-h-12 items-center gap-3 rounded-lg border border-white/15 bg-[#0B0F14] px-3 py-2 ${can ? "cursor-pointer" : ""}`}>
                    <input type="checkbox" id={i === 0 ? "playing" : undefined} checked={playing.includes(p.id)} disabled={!can} className="h-6 w-6 shrink-0 accent-[#41C8F5]"
                      onChange={(e) => { setErrors({ ...errors, playing: undefined }); setOut(e.target.checked ? out.filter((id) => id !== p.id) : [...out, p.id]); }} />
                    <span className="min-w-0 break-words">
                      <span className={`text-lg font-semibold ${can ? "text-white" : "text-gray-300"}`}>{shown(p)}</span>
                      {why(p.id)}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          <ErrorText id="playing-error">{errors.playing}</ErrorText>
          <p id="playing-help" className="mt-2 text-sm text-gray-300">
            {player.players.length > 1 && "Uncheck anyone sitting this one out. "}Each player gets a numbered slot, and {player.players.length > 1 ? "the names in bold show" : "the name in bold shows"} on the board. Anyone else needs a waiver first.
          </p>
          {handles ? (
            <div className="mt-3 space-y-4">
              {player.players.map((p, i) => (
                <HandleField key={p.id} id={`handle-${i}`} label={`Handle or nickname for ${p.name} (optional)`} value={handles[p.id]} error={wrong[p.id]}
                  onChange={(v) => { setWrong({ ...wrong, [p.id]: "" }); setHandles({ ...handles, [p.id]: v }); }} />
              ))}
            </div>
          ) : (
            <button type="button" className={linkBtnCls} onClick={() => setHandles(Object.fromEntries(player.players.map((p) => [p.id, p.handle ?? ""])))}>
              {player.players.some((p) => p.handle) ? "Change a handle or nickname" : "Add a handle or nickname"}
            </button>
          )}
        </fieldset>

        {asks && <SidesPicker players={playing.length} size={size} value={sides} error={errors.sides} onChange={(next) => { setErrors({ ...errors, sides: undefined }); setSides(next); }} />}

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
          {wantsTexts && choices.length > 0 && (
            <fieldset>
              <legend className={labelCls}>How early should we text you?</legend>
              <div className="grid grid-cols-3 gap-2">
                {choices.map((h) => (
                  <label key={h} className="flex min-h-12 cursor-pointer items-center justify-center rounded-lg border-2 border-white/20 bg-[#0B0F14] px-1 text-center font-semibold text-white has-[:checked]:border-[#41C8F5] has-[:checked]:bg-[#41C8F5]/15 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white">
                    <input type="radio" name="early" value={h} checked={h === headsUp} onChange={() => setEarly(h)} className="sr-only" />
                    {h} minutes
                  </label>
                ))}
              </div>
              <p className="mt-1 text-sm text-gray-300">About this long before your game. The time is an estimate.</p>
            </fieldset>
          )}
          <LegalLinks />
        </div>

        {failed && (
          <p role="alert" className="text-sm text-[#FF8A8A]">{failed}</p>
        )}
        <button className={primaryCls} disabled={pending}>{as.how === "alone" ? `Join ${theQueue(kind, several)}` : as.how === "start" ? "Start the party" : "Join the party"}</button>
      </form>
      <button type="button" className="mt-4 min-h-11 text-base text-[#41C8F5] underline underline-offset-2" onClick={onBack}>Back</button>

      <dialog ref={noticeRef} aria-labelledby="notice-heading"
        className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-[#0B0F14] p-0 text-[#ECECEC]">
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-5 px-5 py-8">
          <h2 id="notice-heading" ref={noticeHeadingRef} tabIndex={-1} className={headingCls}>No texts, no heads-up.</h2>
          <p className="text-lg">
            No texts means we can&apos;t text you when you&apos;re almost up. You&apos;ll have to watch the board at the arena.
            If you miss your turn, you lose your spot.
          </p>
          <div className="mt-2">
            <button type="button" className={primaryCls} disabled={pending} onClick={() => {
              setWantsTexts(true);
              void join("notice");
            }}>
              Text me when I&apos;m almost up
            </button>
            {/* This button is a yes to texts, so the full consent wording sits right under it. */}
            <p className="mt-6 text-sm leading-relaxed text-gray-200">{CONSENT_LEAD} {CONSENT_FINE_PRINT}</p>
            <div className="mt-3"><LegalLinks /></div>
          </div>
          <button type="button" className={ghostCls} disabled={pending} onClick={() => join(null)}>
            No texts, I&apos;ll watch the queue myself
          </button>
        </div>
      </dialog>
    </>
  );
}
