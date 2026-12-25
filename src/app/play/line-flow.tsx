"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Users } from "lucide-react";
import type { WaiverPlayer } from "@/lib/line/join";
import { formatPhone, normalizePhone } from "@/lib/line/phone";
import { everyoneOn, inUse, needNewSignature, needOwnWaiver, playersOn, rosterOn, signedFor, withHandles, type SignedCopy } from "@/lib/waiver/waiver";
import { versionLine } from "@/lib/waiver/wording";
import type { NewCopy, NewWaiver } from "@/lib/waiver/store/store";
import type { Invite, Place } from "@/lib/line/store";
import { sayWait, type Wait } from "@/lib/line/wait";
import { checkWaiver, estimate, leaveLine, signNewCopy, signWaiver, type JoinAs, type SignResult } from "./actions";
import AddForm from "./add-form";
import JoinForm from "./join-form";
import WaiverForm from "./waiver-form";
import PlaceScreen, { firstOnly } from "./place-screen";
import SignedScreen from "./signed-screen";
import { ghostCls, headingCls, linkBtnCls, PhoneField, PreviewNote, primaryCls } from "./parts";

type Step = "check" | "none" | "waiver" | "add" | "updated" | "signNew" | "own" | "ask" | "join" | "place" | "notNow";

const SAMPLES = [
  ["(602) 555-0123", "Sam, one player"],
  ["(602) 555-0164", "Jordan, who signed for just their kids"],
  ["(602) 555-0178", "Taylor and a kid, on an older waiver"],
  ["(602) 555-0192", "Robin, with a kid who is 18 now"],
  ["(602) 555-0136", "Lee, on an older waiver, with a kid who is 18 now"],
  ["(602) 555-0145", "a family of four, two of them with handles"],
  ["(602) 555-0187", "Riley, no waiver yet"],
];

/**
 * QR code, waiver check, then join the line or not. The steps share one address on purpose:
 * every visit, link, and refresh starts at the waiver check, so nobody can land on the line step.
 */
export default function LineFlow({ event, from, lostGroup }: {
  event: { code: string; name: string };
  /** The group behind the link they opened, if there is one. */
  from: Invite | null;
  lostGroup: boolean;
}) {
  const [step, setStep] = useState<Step>("check");
  const [mobile, setMobile] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [player, setPlayer] = useState<WaiverPlayer | null>(null);
  const [copies, setCopies] = useState<SignedCopy[]>([]);
  /** The copy signed on this visit, if there is one. */
  const [justSigned, setJustSigned] = useState<SignedCopy | null>(null);
  /** The email typed for it, kept only to show where the copy went. */
  const [typedEmail, setTypedEmail] = useState("");
  /** Goes up each time someone starts fresh on this phone, so the next form can't hold anything from the last one. */
  const [turn, setTurn] = useState(0);
  /** Their spot in the line or in a group, once they have one. */
  const [place, setPlace] = useState<Place | null>(null);
  const [joinAs, setJoinAs] = useState<JoinAs>({ how: "alone" });
  /** Goes off when they'd rather join the line on their own. */
  const [friends, setFriends] = useState(from);
  const [holder, setHolder] = useState<{ copies: SignedCopy[]; player: WaiverPlayer; place: Place } | null>(null);
  const canJoinGroup = friends?.open ? friends : null;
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
  const placeIds = useMemo(() => copies.map((c) => c.id), [copies]);
  const outdated = needNewSignature(copies);
  const grown = needOwnWaiver(copies);

  /** Hands everyone the waivers cover to the line. */
  function showCopies(list: SignedCopy[], number: string, signed: SignedCopy | null, email = "") {
    const players = rosterOn(list);
    setCopies(list);
    setJustSigned(signed);
    setTypedEmail(email);
    if (players.length === 0) {
      // On record, but nobody is covered right now. Someone signs before anything about the line.
      setPlayer(null);
      setStep("updated");
      return;
    }
    setPlayer({ waiverIds: list.map((c) => c.id), players, mobile: number });
    setStep("ask");
  }

  /** Keeps this phone in step with what was just saved. */
  function renamed(typed: Record<string, string>) {
    const next = withHandles(copies, typed);
    setCopies(next);
    if (player) setPlayer({ ...player, players: rosterOn(next) });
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
      const { copies: found, place: spot } = await checkWaiver(mobile, event.code);
      if (found.length > 0) {
        showCopies(found, mobile, null);
        if (spot) showPlace(spot);
      }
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

  function showPlace(spot: Place) {
    if (holder) return backToHolder();
    setPlace(spot);
    setStep("place");
  }

  function join(as: JoinAs) {
    setJoinAs(as);
    setStep("join");
  }

  /** A friend with no phone signs on this one, then the screen goes back to whoever is holding it. */
  function lendPhone(code: string, host: string) {
    if (!player || !place) return;
    const held = { copies, player, place };
    startFresh();
    setHolder(held);
    setFriends({ code, host, open: true });
    setStep("check");
  }
  function backToHolder() {
    if (!holder) return;
    setCopies(holder.copies);
    setPlayer(holder.player);
    setMobile(holder.player.mobile);
    setJustSigned(null);
    setPlace(holder.place);
    setHolder(null);
    setFriends(null);
    setStep("place");
  }

  /** Nothing on the page moves on until the waiver is saved. */
  async function save(job: Promise<SignResult>, then: (copy: SignedCopy) => void) {
    try {
      const result = await job;
      if (!result.ok) return result;
      then(result.copy);
    } catch {
      return { message: "Your waiver isn't saved yet. Check your connection and try again." };
    }
  }

  const signed = (w: NewWaiver) =>
    save(signWaiver(w, event.code), (copy) => {
      // A new waiver on the same number adds to the people already on record.
      const already = normalizePhone(w.adult.mobile) === normalizePhone(player?.mobile ?? mobile) ? copies : [];
      showCopies([...already, copy], w.adult.mobile, copy, w.adult.email);
    });

  /** An 18-year-old's own waiver goes next to the family's, even when they gave their own number. */
  const signedOwn = (w: NewWaiver) => save(signWaiver(w, event.code), (own) => showCopies([...copies, own], player?.mobile ?? w.adult.mobile, own, w.adult.email));

  /** The new copy takes over, and the earlier one stays on record exactly as it was signed. */
  const signedAgain = (input: NewCopy) =>
    save(signNewCopy(input, event.code), (copy) => {
      const kept = copies.map((c) => (c.id === input.replaces ? { ...c, replacedBy: copy.id } : c));
      showCopies([...kept, copy], player?.mobile ?? mobile, copy);
    });

  /** A blank waiver for the next person on the same phone, with nothing left over from the last one. */
  function startFresh() {
    setPlayer(null);
    setCopies([]);
    setJustSigned(null);
    setTypedEmail("");
    setMobile("");
    setOwnFor("");
    setPlace(null);
    setTurn((n) => n + 1);
    setStep("waiver");
  }

  /** The estimated wait for one player, two, and so on. Looked up again while the question is on the screen. */
  const [wait, setWait] = useState<Wait[] | null>(null);
  const asking = step === "ask" || step === "join";
  const most = player?.players.length ?? 1;
  useEffect(() => {
    if (!asking) return;
    let stop = false;
    const look = async () => {
      const now = await estimate(most, event.code).catch(() => null);
      if (!stop && now) setWait(now);
    };
    void look();
    const timer = setInterval(look, 15000);
    return () => { stop = true; clearInterval(timer); };
  }, [asking, most, event.code]);

  const question = canJoinGroup ? `Do you want to join ${firstOnly(canJoinGroup.host)}'s party?` : "Do you want to join the queue now?";

  /** One box for each player who has turned 18 since someone signed for them. */
  const ownWaivers = grown.map((n) => (
    <div key={n} className="rounded-lg border border-[#FF6B6B]/80 bg-[#1A2129] px-4 py-3">
      <p className="text-[#ECECEC]"><strong className="text-white">{n} is 18 now.</strong> They need to sign their own waiver before they play.</p>
      <button type="button" className={linkBtnCls} onClick={() => { setOwnFor(n); setStep("own"); }}>I&apos;m {n} Sign my own waiver</button>
    </div>
  ));

  return (
    <>
      <PreviewNote>
        Preview: use made-up names only. Waivers you sign here are saved, and you can <a className="text-[#41C8F5] underline" href="/waivers">find them here</a>. No texts go out, and only alteredcombat.com addresses get the email. The queue is on <a className="text-[#41C8F5] underline" href={`/board?e=${event.code}`} target="_blank">the board</a>. Event: {event.name}.
      </PreviewNote>

      {holder && (
        <div className="mb-5 rounded-lg border border-[#41C8F5]/60 bg-[#1A2129] px-4 py-2">
          <p className="text-[#ECECEC]">Adding a friend to your party on this phone.</p>
          <button type="button" className={linkBtnCls} onClick={backToHolder}>Back to my party</button>
        </div>
      )}

      {step === "check" && (
        <>
          {!holder && (from || lostGroup) && (
            <div className="mb-5 rounded-lg border border-[#41C8F5]/60 bg-[#1A2129] px-4 py-3 text-lg text-white">
              {!from ? <>That party isn&apos;t there anymore. Ask your friend for a new link, or join the queue yourself.</>
                : from.open ? <>{from.host} wants you in their party, so you&apos;ll play in the same game.</>
                : <>{firstOnly(from.host)}&apos;s party is already in the queue, so nobody can be added. You can still join the queue yourself.</>}
            </div>
          )}
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>First, your waiver.</h1>
          <p className="mt-3 text-[#ECECEC]">Every player needs a waiver before they play. Enter your mobile number, and we&apos;ll check if you have one.</p>
          <form noValidate onSubmit={check} className="mt-6 space-y-4">
            <PhoneField id="check-mobile" value={mobile} onChange={(v) => { setError(""); setMobile(v); }} error={error} />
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

      {step === "waiver" && <WaiverForm key={turn} mobile={player?.mobile ?? mobile} onDone={signed} />}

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
                Please sign the new one before you join the queue. We filled in who&apos;s on it: {list(outdated.flatMap(playersOn))}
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
          {justSigned ? (
            <div className="mb-6">
              <SignedScreen key={justSigned.id} copy={justSigned} typedEmail={typedEmail} eventCode={event.code} headingRef={headingRef} onAnother={startFresh}>
                <p className="mt-2 text-[#ECECEC]">It covers {list(everyoneOn(copies))}</p>
                <button type="button" className={`${linkBtnCls} text-center`} onClick={() => setStep("add")}>Someone missing? Add them</button>
              </SignedScreen>
            </div>
          ) : (
            <div role="status" className="mb-6 rounded-lg border border-green-400/60 bg-[#1A2129] px-4 py-3">
              <p className="text-lg font-semibold text-white">You already have a waiver on record.</p>
              <p className="mt-1 text-[#ECECEC]">It covers {list(everyoneOn(copies))}</p>
              <button type="button" className={linkBtnCls} onClick={() => setStep("add")}>Someone missing? Add them</button>
            </div>
          )}
          {outdated.length > 0 && (
            <div className="mb-6 rounded-lg border border-[#FF6B6B]/80 bg-[#1A2129] px-4 py-3">
              <p className="text-[#ECECEC]"><strong className="text-white">Not covered yet:</strong> {list(outdated.flatMap(playersOn))} We&apos;ve updated our waiver, so they need the new one.</p>
              <button type="button" className={linkBtnCls} onClick={() => setStep("signNew")}>Sign the new waiver</button>
            </div>
          )}
          {grown.length > 0 && <div className="mb-6 space-y-3">{ownWaivers}</div>}
          {justSigned
            ? <h2 className={headingCls}>{question}</h2>
            : <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{question}</h1>}
          {/* Keeps its height, so the buttons don't move when it comes in. */}
          <p role="status" className="mt-3 min-h-7 text-lg font-semibold text-white">{wait && sayWait(wait[Math.min(most, wait.length) - 1])}</p>
          {canJoinGroup ? (
            <div className="mt-4 space-y-3">
              <button type="button" className={primaryCls} onClick={() => join({ how: "group", code: canJoinGroup.code })}>Yes, join the party</button>
              {!holder && <button type="button" className={ghostCls} onClick={() => setFriends(null)}>No, I&apos;ll play without them</button>}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <button type="button" className={primaryCls} onClick={() => join({ how: "alone" })}>Yes, join the queue</button>
              <button type="button" className={`gap-2 ${ghostCls}`} onClick={() => join({ how: "start" })}><Users aria-hidden className="h-5 w-5" /> Play as a party</button>
              <p className="pb-1 text-center text-sm text-gray-300">Friends on their own waivers? A party gets called for the same game.</p>
              <button type="button" className={ghostCls} onClick={() => setStep("notNow")}>No, not right now</button>
            </div>
          )}
          {justSigned && (
            <div className="mt-8"><PreviewNote>
              <p className="font-semibold text-white">Preview only: what&apos;s on record</p>
              <ul className="mt-1 space-y-2">
                {[...copies].reverse().map((c) => (
                  <li key={c.id}>
                    <p className="font-semibold text-gray-100">
                      {c.id === justSigned.id ? "New signed copy" : c.replacedBy ? "Earlier copy, kept as it was signed" : outdated.includes(c) ? "Also on this number, on an older version" : "Also on this number"}
                    </p>
                    <p>Covers {list(signedFor(c))}{c.turned18?.length ? ` ${list(c.turned18)} is 18 now.` : ""}</p>
                    <p>Signed by {c.signer} {new Date(c.signedAt).toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })} Arizona time.</p>
                    <p>Event: {c.event ?? "none"}. {versionLine(c.version)}.</p>
                    {c.offers !== undefined && <p>Offers and news by email: {c.offers ? "yes" : "no"}.</p>}
                  </li>
                ))}
              </ul>
            </PreviewNote></div>
          )}
        </>
      )}

      {step === "join" && player && (
        <JoinForm player={player} eventCode={event.code} as={joinAs} host={canJoinGroup && firstOnly(canJoinGroup.host)} onHandles={renamed} wait={wait} onNeedsWaiver={() => setStep("check")} onPlace={showPlace} onBack={() => setStep("ask")} />
      )}

      {step === "place" && place && (
        <>
          {canJoinGroup && place.group?.code !== canJoinGroup.code && (
            <div className="mb-5 rounded-lg border border-[#41C8F5]/60 bg-[#1A2129] px-4 py-3 text-[#ECECEC]">
              <p>You already have a spot. To play with {canJoinGroup.host}, give it up and join their party.</p>
              <button type="button" className={linkBtnCls} onClick={async () => {
                try {
                  await leaveLine(copies.map((c) => c.id), event.code);
                  join({ how: "group", code: canJoinGroup.code });
                } catch {
                  // Nothing changed, so the button is still there to press again.
                }
              }}>Give up my spot and join {canJoinGroup.host}</button>
            </div>
          )}
          <PlaceScreen first={place} waiverIds={placeIds} eventCode={event.code} onLeft={() => setStep(player ? "ask" : "check")} onLend={lendPhone} />
        </>
      )}

      {step === "notNow" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>You&apos;re all set.</h1>
          <p className="mt-3 text-lg text-[#ECECEC]">
            Your waiver is on record, and you&apos;re not in the queue. Want to play later? Scan the QR code at the arena again.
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
