"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { RectangleGoggles, Target, Users, Zap } from "lucide-react";
import { activation, agesFor, canPlay, theQueue, tooYoungFor, type Activation, type Kind } from "@/lib/line/activations";
import type { WaiverPlayer } from "@/lib/line/join";
import { formatPhone, normalizePhone } from "@/lib/line/phone";
import { everyoneOn, inUse, needNewSignature, needOwnWaiver, playersOn, rosterOn, signedFor, withHandles, type SignedCopy } from "@/lib/waiver/waiver";
import { versionLine } from "@/lib/waiver/wording";
import type { NewCopy, NewWaiver } from "@/lib/waiver/store/store";
import type { Invite, Place } from "@/lib/line/store";
import { sayWait, shortWait } from "@/lib/line/wait";
import { whyClosed, type Opening } from "@/lib/line/when";
import { checkWaiver, leaveLine, mySpots, outlook, signNewCopy, signWaiver, type JoinAs, type Outlook, type SignResult } from "./actions";
import AddForm from "./add-form";
import JoinForm from "./join-form";
import WaiverForm from "./waiver-form";
import PlaceScreen, { firstOnly } from "./place-screen";
import SignedScreen from "./signed-screen";
import { ghostCls, headingCls, linkBtnCls, PhoneField, PreviewNote, primaryCls } from "./parts";

type Step = "queue" | "check" | "none" | "waiver" | "add" | "updated" | "signNew" | "own" | "ask" | "choose" | "join" | "place" | "notNow";

const ICONS = { laser: Zap, vr: RectangleGoggles, nerf: Target };

/** Where a phone remembers which waivers it joined with, for one event. Only the queue link reads it. */
const remembered = (code: string) => `ac-queue-${code}`;

/**
 * QR code, waiver check, then join the queue or not. The steps share one address on purpose: a visit, link, or refresh starts at the waiver check,
 * so nobody can land on the joining step. The queue link starts one step earlier, on the waits, and goes through the same check to join.
 */
export default function LineFlow({ event, from, lostGroup, toQueue, fresh }: {
  event: { code: string; name: string; /** What people can play here. Each one has its own queue. */ activations: Activation[] } & Opening;
  /** The group behind the link they opened, if there is one. */
  from: Invite | null;
  lostGroup: boolean;
  /** They came by the queue link, so it opens on the waits. */
  toQueue: boolean;
  /** Preview only: a made-up number nobody has signed with yet. */
  fresh: string;
}) {
  const start: Step = toQueue ? "queue" : "check";
  const [step, setStep] = useState<Step>(start);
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
  const here = event.activations.map((a) => a.kind);
  const several = here.length > 1;
  /** Which queue they picked. With only one here, it's that one. */
  const [kind, setKind] = useState<Kind>(here[0]);
  /** Every spot this phone's people have. A family can be in more than one queue, but each player is in one. */
  const [places, setPlaces] = useState<Place[]>([]);
  /** The spot on the screen: in a queue, or in a group. */
  const [place, setPlace] = useState<Place | null>(null);
  const [joinAs, setJoinAs] = useState<JoinAs>({ how: "alone" });
  /** Goes off when they'd rather join the line on their own. */
  const [friends, setFriends] = useState(from);
  const [holder, setHolder] = useState<{ copies: SignedCopy[]; player: WaiverPlayer; place: Place; places: Place[] } | null>(null);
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

  const closed = whyClosed(event, event.name);
  /** True while the queue link is opening on a spot this phone joined with. */
  const [known, setKnown] = useState(false);
  // Storage can be off or full on some phones. Then they type their number, and nothing else changes.
  function forget() {
    setKnown(false);
    try { localStorage.removeItem(remembered(event.code)); } catch {}
  }
  useEffect(() => {
    if (step !== "place" || holder || places.length === 0) return;
    try { localStorage.setItem(remembered(event.code), JSON.stringify(copies.map((c) => c.id))); } catch {}
  }, [step, holder, places.length, copies, event.code]);
  useEffect(() => {
    if (!toQueue) return;
    let stop = false;
    void (async () => {
      try {
        const ids = JSON.parse(localStorage.getItem(remembered(event.code)) ?? "[]");
        if (!Array.isArray(ids) || ids.length === 0) return;
        const { copies: found, places: spots } = await mySpots(ids, event.code);
        if (stop) return;
        // They played or left, or it was another day.
        if (spots.length === 0) return localStorage.removeItem(remembered(event.code));
        setCopies(found);
        setPlayer({ waiverIds: ids, players: rosterOn(found), mobile: spots[0].mobile });
        setPlaces(spots);
        setPlace(spots[0]);
        setKnown(true);
        setStep((now) => (now === "queue" ? "place" : now));
      } catch {}
    })();
    return () => { stop = true; };
  }, [toQueue, event.code]);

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
      const { copies: found, places: spots } = await checkWaiver(mobile, event.code);
      if (found.length > 0) {
        showCopies(found, mobile, null);
        setPlaces(spots);
        if (spots.length > 0) showPlace(spots[0]);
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
    setPlaces((all) => [...all.filter((p) => p.id !== spot.id), spot]);
    setPlace(spot);
    // Who has a spot just changed.
    setNow(null);
    setStep("place");
  }

  function join(as: JoinAs) {
    setJoinAs(as);
    // A friend's party is already for one of them.
    if (as.how === "group" && canJoinGroup) setKind(canJoinGroup.kind);
    setStep(as.how !== "group" && several ? "choose" : "join");
  }

  /** Their game is over, or they left. If someone else on this phone still has a spot, that's next. */
  function gone(id: string) {
    const left = places.filter((p) => p.id !== id);
    setPlaces(left);
    if (left.length > 0) setPlace(left[0]);
    else {
      forget();
      setStep(player ? "ask" : start);
    }
  }

  /** A friend with no phone signs on this one, then the screen goes back to whoever is holding it. */
  function lendPhone(code: string, host: string, forKind: Kind) {
    if (!player || !place) return;
    const held = { copies, player, place, places };
    startFresh();
    setHolder(held);
    setFriends({ code, host, open: true, kind: forKind });
    setStep("check");
  }
  function backToHolder() {
    if (!holder) return;
    setCopies(holder.copies);
    setPlayer(holder.player);
    setMobile(holder.player.mobile);
    setJustSigned(null);
    setPlace(holder.place);
    setPlaces(holder.places);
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
    setPlaces([]);
    setTurn((n) => n + 1);
    setStep("waiver");
  }

  /** Each queue's wait, and who can't join what. Looked up again while someone is deciding. */
  const [now, setNow] = useState<Outlook | null>(null);
  const asking = step === "queue" || step === "ask" || step === "choose" || step === "join" || step === "place";
  useEffect(() => {
    if (!asking) return;
    let stop = false;
    const look = async () => {
      const next = await outlook(placeIds, event.code).catch(() => null);
      if (!stop && next) setNow(next);
    };
    void look();
    const timer = setInterval(look, 15000);
    return () => { stop = true; clearInterval(timer); };
  }, [asking, placeIds, event.code, places]);
  const limits = now?.limits ?? {};
  const players = player?.players ?? [];
  const free = (k: Kind) => players.filter((p) => canPlay(limits, p.id, k));
  /** The wait for everyone here who can be in that queue. */
  const waitFor = (k: Kind) => { const list = now?.waits[k]; return list && list[Math.min(Math.max(free(k).length, 1), list.length) - 1]; };
  const asked = waitFor(canJoinGroup?.kind ?? here[0]);
  const busy = players.filter((p) => limits[p.id]?.inQueue);
  const someoneFree = Boolean(now) && here.some((k) => free(k).length > 0);

  const question = closed || (canJoinGroup ? `Do you want to join ${firstOnly(canJoinGroup.host)}'s party?` : "Do you want to join the queue now?");

  /** One box for each player who has turned 18 since someone signed for them. */
  const ownWaivers = grown.map((n) => (
    <div key={n} className="rounded-lg border border-[#FF6B6B]/80 bg-[#1A2129] px-4 py-3">
      <p className="text-[#ECECEC]"><strong className="text-white">{n} is 18 now.</strong> They need to sign their own waiver before they play.</p>
      <button type="button" className={linkBtnCls} onClick={() => { setOwnFor(n); setStep("own"); }}>I&apos;m {n} Sign my own waiver</button>
    </div>
  ));

  /** Each queue and its wait. It keeps its height, so nothing below it moves when the waits come in. */
  const waitList = several ? (
    <dl className="mt-3 text-lg text-white">
      {here.map((k) => { const w = waitFor(k); return (
        <div key={k} className="flex min-h-8 gap-3"><dt className="w-24 shrink-0 font-semibold">{activation(k).name}</dt><dd className="text-[#ECECEC]">{w && <>{shortWait(w)}</>}</dd></div>
      ); })}
    </dl>
  ) : <p role="status" className="mt-3 min-h-7 text-lg font-semibold text-white">{asked && sayWait(asked)}</p>;

  /** Only what still needs a look. Once something is approved, its number comes off this list. The made-up people behind the others are still there. */
  const samples = (
    <div className="mt-6 rounded-lg border border-dashed border-white/30 px-3 py-2 text-sm text-gray-300">
      <p>Preview only, made-up numbers to try:</p>
      <ul>
        {[["(602) 555-0145", "a family of four. Join, pick teams, and see your number in line."], [fresh, "no waiver yet. Sign one, then tap No, not right now."]].map(([number, what]) => (
          <li key={number}>
            <button type="button" className={linkBtnCls} onClick={() => { setError(""); setMobile(number); }}>{number}</button> {what}
          </li>
        ))}
      </ul>
    </div>
  );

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

      {step === "queue" && (
        <>
          <p className="mb-1 text-lg font-semibold text-[#41C8F5]">{event.name}</p>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{closed || (several ? "The queues right now" : "The queue right now")}</h1>
          {closed ? <p className="mt-3 text-lg text-[#ECECEC]">Come back to this page then to see the wait, join, or check your spot.</p> : (
            <>
              {waitList}
              <p className="mt-2 text-sm text-gray-300">Waits are for one player. A party can take longer.</p>
              <h2 className="mt-7 text-xl font-bold text-white">Join, or see your spot</h2>
              <form noValidate onSubmit={check} className="mt-3 space-y-4">
                <PhoneField id="check-mobile" value={mobile} onChange={(v) => { setError(""); setMobile(v); }} error={error} />
                <button className={primaryCls} disabled={pending}>Continue</button>
              </form>
              {samples}
            </>
          )}
        </>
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
          {samples}
        </>
      )}

      {step === "none" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>We don&apos;t see a waiver for that number.</h1>
          <p className="mt-3 text-[#ECECEC]">We checked {formatPhone(mobile)}. Fill one out now.</p>
          <div className="mt-6 space-y-3">
            <button type="button" className={primaryCls} onClick={() => setStep("waiver")}>Fill out a waiver</button>
            <button type="button" className={ghostCls} onClick={() => setStep(start)}>Try another number</button>
          </div>
        </>
      )}

      {step === "waiver" && <WaiverForm key={turn} mobile={player?.mobile ?? mobile} here={here} onDone={signed} />}

      {step === "add" && (
        <AddForm copies={inUse(copies)} here={here} onDone={signedAgain} onNew={() => setStep("waiver")} onBack={() => setStep("ask")} />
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
        <WaiverForm mobile="" here={here} ownFor={ownFor.replace(/ \S\.$/, "")} onDone={signedOwn} onBack={() => setStep(player ? "ask" : "updated")} />
      )}

      {step === "signNew" && (
        <AddForm updated copies={outdated} here={here} onDone={signedAgain} onNew={() => setStep("waiver")} onBack={() => setStep(player ? "ask" : "updated")} />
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
          {!closed && (canJoinGroup ? <p role="status" className="mt-3 min-h-7 text-lg font-semibold text-white">{asked && sayWait(asked)}</p> : waitList)}
          {closed ? event.phase === "before" && <p className="mt-3 text-lg text-[#ECECEC]">Your waiver is on record, so you can join from anywhere at the event once it opens.</p> : canJoinGroup ? (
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

      {step === "choose" && player && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>What do you want to play?</h1>
          <p className="mt-3 text-[#ECECEC]">Choose one. You can only be in one queue at a time, so you don&apos;t get called to two games at once.</p>
          <div className="mt-5 space-y-3">
            {here.map((k) => {
              const Icon = ICONS[k];
              const [can, w] = [free(k).length > 0, waitFor(k)];
              const young = players.filter((p) => !limits[p.id]?.inQueue && limits[p.id]?.tooYoung.includes(k)).map((p) => p.name);
              return (
                <button key={k} type="button" disabled={!can} onClick={() => { setKind(k); setStep("join"); }}
                  className="flex w-full items-start gap-4 rounded-xl border-2 border-[#41C8F5]/60 bg-[#1A2129] px-4 py-4 text-left hover:border-[#41C8F5] hover:bg-[#41C8F5]/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-default disabled:border-white/15 disabled:hover:bg-[#1A2129]">
                  <Icon aria-hidden className={`mt-0.5 h-8 w-8 shrink-0 ${can ? "text-[#41C8F5]" : "text-gray-500"}`} />
                  <span className="min-w-0">
                    <span className={`block text-xl font-bold ${can ? "text-white" : "text-gray-300"}`}>{activation(k).name}</span>
                    <span className="block text-[#ECECEC]">{agesFor(k)}</span>
                    {can && <span className="block min-h-6 text-[#ECECEC]">{w && (w.minutes === 0 && !w.playing ? "No wait right now" : `Estimated wait: ${shortWait(w)}`)}</span>}
                    {young.length > 0 && <span className="mt-1 block text-sm text-[#FF8A8A]">{tooYoungFor(young, k)}{can && " Everyone else can still join."}</span>}
                  </span>
                </button>
              );
            })}
          </div>
          {busy.length > 0 && <p className="mt-4 text-sm text-gray-300">Already in a queue: {list(busy.map((p) => p.name))}</p>}
          <button type="button" className={`mt-2 ${linkBtnCls}`} onClick={() => setStep("ask")}>Back</button>
        </>
      )}

      {step === "join" && player && (
        <JoinForm key={kind} player={player} eventCode={event.code} queue={event.activations.find((a) => a.kind === kind)!} several={several} limits={limits} as={joinAs} host={canJoinGroup && firstOnly(canJoinGroup.host)} onHandles={renamed} wait={now?.waits[kind] ?? null} onNeedsWaiver={() => setStep("check")} onPlace={showPlace} onBack={() => setStep(joinAs.how !== "group" && several ? "choose" : "ask")} />
      )}

      {step === "place" && place && (
        <>
          {canJoinGroup && place.group?.code !== canJoinGroup.code && (
            <div className="mb-5 rounded-lg border border-[#41C8F5]/60 bg-[#1A2129] px-4 py-3 text-[#ECECEC]">
              <p>You already have a spot. To play with {canJoinGroup.host}, give it up and join their party.</p>
              <button type="button" className={linkBtnCls} onClick={async () => {
                try {
                  await leaveLine(copies.map((c) => c.id), event.code, place.id);
                  setPlaces(places.filter((p) => p.id !== place.id));
                  join({ how: "group", code: canJoinGroup.code });
                } catch {
                  // Nothing changed, so the button is still there to press again.
                }
              }}>Give up my spot and join {canJoinGroup.host}</button>
            </div>
          )}
          <PlaceScreen key={place.id} first={place} waiverIds={placeIds} eventCode={event.code} several={several} onLeft={() => gone(place.id)} onLend={lendPhone} />
          {known && !holder && (
            <button type="button" className={`mt-4 block ${linkBtnCls}`} onClick={() => { forget(); setPlayer(null); setCopies([]); setPlace(null); setPlaces([]); setMobile(""); setStep("queue"); }}>Not you? Use another number</button>
          )}
          {(places.length > 1 || someoneFree) && !holder && (
            <div className="mt-6 border-t border-white/15 pt-3">
              {places.filter((p) => p.id !== place.id).map((p) => (
                <button key={p.id} type="button" className={`${linkBtnCls} block`} onClick={() => setPlace(p)}>
                  See {list(p.people.filter((x) => x.you).map((x) => x.name))} in {theQueue(p.kind, several)}
                </button>
              ))}
              {someoneFree && <button type="button" className={`${linkBtnCls} block`} onClick={() => setStep("ask")}>Put someone else in {several ? "a" : "the"} queue</button>}
            </div>
          )}
        </>
      )}

      {step === "notNow" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className={headingCls}>You&apos;re all set.</h1>
          <p className="mt-3 text-lg text-[#ECECEC]">
            Your waiver is on record, but you&apos;re not in the queue. Want to play later? Join from anywhere at the event.
          </p>
          <button type="button" className={`mt-6 ${primaryCls}`} onClick={() => join({ how: "alone" })}>Join the queue</button>
          <button type="button" className="mt-6 text-sm text-gray-300 underline" onClick={() => window.location.reload()}>Preview only: start over</button>
        </>
      )}
    </>
  );
}

function list(names: string[]): string {
  return new Intl.ListFormat("en-US").format(names);
}
