"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Copy, Users } from "lucide-react";
import QRCode from "qrcode";
import { theQueue, youreNext, type Kind } from "@/lib/line/activations";
import { formatPhone } from "@/lib/line/phone";
import { FIRST_TEXT_WHEN, NEXT_TEXT_WHEN } from "@/lib/line/wording";
import { partyColor, TEAM_COLORS } from "@/lib/line/party-colors";
import type { BoardParty, Place } from "@/lib/line/store";
import { sayWait } from "@/lib/line/wait";
import { nth } from "@/lib/line/when";
import { allHere, leaveLine, whereAmI } from "./actions";
import type { Ask, Team } from "@/lib/line/teams";
import SidesPicker from "./sides-picker";
import { cardCls, ghostCls, headingCls, linkBtnCls, primaryCls } from "./parts";

const EVERY = 4000;

/** Someone's spot: a group that's still filling up, or the line. It keeps itself up to date while the page is open. */
export default function PlaceScreen({ first, waiverIds, eventCode, several, onLeft, onLend }: {
  first: Place; waiverIds: string[]; eventCode: string; /** Whether the event has more than one queue, so it says which one this is. */ several: boolean;
  onLeft: () => void; onLend: (code: string, host: string, kind: Kind) => void;
}) {
  const [sides, setSides] = useState<Ask | null>(null);
  const [unsaid, setUnsaid] = useState(false);
  const [place, setPlace] = useState(first);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [failed, setFailed] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { id, kind, size, status, group, people, onDeck, gamesBefore, number, decks, wait } = place;
  const queue = theQueue(kind, several);
  const mine = people.filter((p) => p.you).length;
  const slots = people.flatMap((p) => p.slot ?? []);

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [status]);

  useEffect(() => {
    if (status === "done" || busy) return;
    let stop = false;
    const look = async () => {
      if (document.hidden) return;
      const now = await whereAmI(waiverIds, eventCode, id).catch(() => null);
      if (!stop && now) setPlace(now);
    };
    void look();
    const timer = setInterval(look, EVERY);
    return () => { stop = true; clearInterval(timer); };
  }, [status, busy, waiverIds, eventCode, id]);

  async function press(work: () => Promise<void>) {
    setBusy(true);
    setFailed(false);
    await work().catch(() => setFailed(true));
    setBusy(false);
  }
  const asks = place.red !== undefined && people.length > 1;
  const goIn = () => asks && !sides ? (setUnsaid(true), document.getElementById("sides")?.focus()) : press(async () => {
    const now = await allHere(waiverIds, eventCode, id, sides);
    if (now) setPlace(now);
  });
  const goOut = () => press(async () => {
    await leaveLine(waiverIds, eventCode, id);
    onLeft();
  });

  const members = (group || people.length > 1) && (
    <section className="rounded-xl border-[3px] border-[#41C8F5] bg-[#1A2129] p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
        <Users aria-hidden className="h-5 w-5 text-[#41C8F5]" /> {status === "gathering" ? `${people.length} of ${size} players` : `Your party of ${people.length}`}
      </h2>
      <ul aria-live="polite" className="mt-2 divide-y divide-white/10">
        {people.map((p, i) => (
          <li key={i} className="flex items-baseline gap-2 py-2 text-lg text-white">
            {p.slot && <span className="w-7 shrink-0 text-right tabular-nums text-gray-300"><span className="sr-only">Slot </span>{p.slot}.</span>}
            <span className="min-w-0 break-words">{p.name}{p.legal && <span className="text-base text-gray-300"> ({p.legal})</span>}</span>
            {p.you && mine < people.length && <span className="ml-auto shrink-0 text-sm text-gray-300">{mine === 1 ? "you" : "with you"}</span>}
          </li>
        ))}
      </ul>
    </section>
  );

  const out = status !== "done" && (
    <div>
      {sure ? (
        <div className={cardCls}>
          <p className="text-[#ECECEC]">
            {status === "gathering" ? <>Leave this party?</> : <>Leave {queue}? You&apos;ll lose your spot.</>}
            {mine < people.length && <> Only your {mine === 1 ? "spot goes" : `${mine} spots go`}. Everyone else stays together.</>}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button type="button" className={`${ghostCls} px-3`} disabled={busy} onClick={goOut}>Leave</button>
            <button type="button" className={`${ghostCls} px-3`} disabled={busy} onClick={() => setSure(false)}>Stay</button>
          </div>
        </div>
      ) : (
        <button type="button" className={linkBtnCls} onClick={() => setSure(true)}>{status === "gathering" ? "Leave the party" : `Leave ${queue}`}</button>
      )}
      {failed && <p role="alert" className="mt-2 text-sm text-[#FF8A8A]">That didn&apos;t go through. Check your connection and try again.</p>}
    </div>
  );

  if (status === "gathering" && group)
    return (
      <div className="space-y-4">
        <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{group.youHost ? "Your party" : `You're in ${firstOnly(group.host)}'s party.`}</h1>
        {group.youHost ? (
          <>
            <ShareGroup code={group.code} eventCode={eventCode} />
            {members}
            <button type="button" className={linkBtnCls} onClick={() => onLend(group.code, group.host, kind)}>Friend without a phone? Add them on this one</button>
            {asks && <div className={cardCls}><SidesPicker players={people.length} size={size} value={sides} error={unsaid && !sides ? "Pick one." : undefined} onChange={setSides} /></div>}
            <div>
              <button type="button" className={primaryCls} disabled={busy} onClick={goIn}>We&apos;re all here</button>
              <p className="mt-2 text-[#ECECEC]">
                You&apos;re not in {queue} yet. This puts {people.length === 1 ? `you in ${queue}` : `${people.length === 2 ? "both" : `all ${people.length}`} players in ${queue} together`}, and nobody can be added after that.
              </p>
            </div>
          </>
        ) : (
          <>
            <p className="text-[#ECECEC]">You&apos;re not in {queue} yet. {group.host} taps &quot;We&apos;re all here&quot; once everyone&apos;s on the list, and then you all go in {queue} together.</p>
            {members}
          </>
        )}
        {out}
      </div>
    );

  if (status === "done")
    return (
      <>
        <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Thanks for playing!</h1>
        <button type="button" className={`mt-6 ${primaryCls}`} onClick={onLeft}>Play again</button>
      </>
    );

  const up = status === "called";
  const party = people.length > 1;
  const slot = slots.length === 1 && <p className="mt-1 text-[#ECECEC]">You have slot {slots[0]} of {size}.</p>;
  return (
    <div className="space-y-4">
      <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{up ? youreNext(kind, several) : party ? `Your party is in ${queue}.` : `You're in ${queue}.`}</h1>
      {/* The same order as the board: On Deck 1, On Deck 2, then everyone else. Whoever is on a deck finds their own spot inside it. */}
      <div className="space-y-2">
        <Deck title="On Deck 1" tone="text-green-400" edge="border-green-400/60" game={decks?.ready ?? []}>
          {up && <><p className="mt-1 text-lg text-white">Head to the gate{party ? " together" : ""}.</p><YourTeam place={place} />{slot}</>}
        </Deck>
        <Deck title="On Deck 2" tone="text-amber-400" edge="border-amber-400/70" game={decks?.onDeck ?? []}>
          {!up && onDeck && <><p className="mt-1 text-lg text-white">You&apos;re after them. Stay close.</p><YourTeam place={place} />{slot}</>}
        </Deck>
      </div>
      {!up && !onDeck && gamesBefore !== undefined && (
        <section role="status" className={cardCls}>
          {number !== undefined && <p className="text-2xl font-bold leading-tight text-white">{party ? `Your party of ${people.length} is` : "You're"} <span className="text-[#41C8F5]">{nth(number)}</span> in line.</p>}
          {wait && <p className="mt-2 text-lg text-[#ECECEC]">{sayWait(wait)}</p>}
          <p className="mt-1 text-[#ECECEC]">{gamesBefore === 1 ? "One game goes" : `${gamesBefore} games go`} before yours.</p>
          {party && <p className="mt-2 text-sm text-gray-300">Smaller parties may go first to fill open slots. You keep your place.</p>}
        </section>
      )}
      {!up && (
        <p className="text-lg text-[#ECECEC]">
          {place.texts ? (onDeck ? "You're on deck now." : `We'll text ${formatPhone(place.mobile)} ${place.told ? NEXT_TEXT_WHEN : place.headsUp ? `about ${place.headsUp} minutes before your game` : FIRST_TEXT_WHEN}.`) : "You won't get texts, so watch the board at the arena for your name."}
        </p>
      )}
      {members}
      {out}
    </div>
  );
}

/** "You're on the red team." It says so when a team changed, and when there wasn't a way to give a party what they asked for. */
function YourTeam({ place: { people, red, size, sides } }: { place: Place }) {
  if (red === undefined || people.some((p) => !p.slot)) return null;
  const teamOf = (p: Place["people"][number]): Team => (p.slot! <= red ? "red" : "blue");
  const on = (team: Team) => people.filter((p) => teamOf(p) === team);
  const name = (team: Team) => <strong style={{ color: TEAM_COLORS[team] }}>{team}</strong>;
  const and = (names: string[]) => new Intl.ListFormat("en-US").format(names);
  const both = on("red").length > 0 && on("blue").length > 0;
  const changed = people.filter((p) => p.moved).map((p) => p.name);
  return (
    <div className="mt-1 text-lg text-white">
      {changed.length > 0 && <p>{people.length === 1 ? "Your team changed." : changed.length === people.length ? "Your teams changed." : `${and(changed)} changed teams.`}</p>}
      {!both
        ? <p>{people.length === 1 ? "You're" : "You're all"} on the {name(teamOf(people[0]))} team.</p>
        : (["red", "blue"] as const).map((team) => <p key={team}>{on(team).length === 1 && on(team)[0].you && people.filter((p) => p.you).length === 1 ? "You're" : `${and(on(team).map((p) => p.name))} ${on(team).length === 1 ? "is" : "are"}`} on the {name(team)} team.</p>)}
      {sides === "same" && both && changed.length === 0 && people.length <= Math.ceil(size / 2) && <p className="mt-1 text-sm text-gray-300">There weren&apos;t enough open slots on one team for all of you.</p>}
      {sides === "against" && !both && changed.length === 0 && people.length > 1 && <p className="mt-1 text-sm text-gray-300">The only open slots were on one team, so you&apos;re playing together.</p>}
    </div>
  );
}

/**
 * One deck, folded to its count and a line of names so a player's own spot stays on the screen. A tap opens the rest.
 * It holds what the public board shows, in the board's party colors, and nothing more. children is the player's own spot, when they're on this deck.
 */
function Deck({ title, tone, edge, game, children }: { title: string; tone: string; edge: string; game: BoardParty[]; children: ReactNode }) {
  const parties = [...game].sort((a, b) => a.players[0].slot - b.players[0].slot);
  const names = parties.flatMap((p) => p.players.map((x) => x.name));
  const mine = Boolean(children);
  return (
    <section role={mine ? "status" : undefined} className={`rounded-xl border bg-[#1A2129] px-4 py-2 ${mine ? `border-2 py-3 ${edge}` : "border-white/15"}`}>
      {mine && <p className={`text-2xl font-bold leading-tight ${tone}`}>{title}</p>}
      {children}
      {names.length === 0 ? (
        <p className="flex min-h-11 items-center justify-between gap-3"><span className={`text-lg font-bold ${tone}`}>{title}</span><span className="text-sm text-gray-300">Nobody yet</span></p>
      ) : (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-white [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              {!mine && <span className={`block text-lg font-bold leading-snug ${tone}`}>{title}</span>}
              <span className="block truncate text-sm text-[#ECECEC] group-open:hidden">{names.join(", ")}</span>
              <span className="hidden text-sm text-gray-300 group-open:block">Everyone on this deck</span>
            </span>
            <span className="shrink-0 text-sm text-gray-300">{names.length} {names.length === 1 ? "player" : "players"}</span>
            <ChevronDown aria-hidden className="h-5 w-5 shrink-0 text-gray-300 group-open:rotate-180" />
          </summary>
          <ul className="flex flex-wrap gap-2 pb-2 pt-1 text-white">
            {parties.map((p) => (
              <li key={p.players[0].slot} className="max-w-full break-words rounded-lg bg-[#0B0F14] px-3 py-1" style={p.color === null ? undefined : { background: partyColor(p.color) }}>{p.players.map((x) => x.name).join(", ")}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** "Sam P." reads badly with 's on the end, so it's "Sam's party". A handle never ends that way, so it stays whole. */
export const firstOnly = (name: string) => name.replace(/ \S\.$/, "");

/** The group's link, as a QR code to hold up and a button to text it. The link holds the group's code and nothing about anyone. */
function ShareGroup({ code, eventCode }: { code: string; eventCode: string }) {
  const [copied, setCopied] = useState<"" | "copied" | "failed">("");
  const url = `${window.location.origin}/play?e=${encodeURIComponent(eventCode)}&g=${encodeURIComponent(code)}`;
  const qr = useMemo(() => {
    const { data, size } = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
    let path = "";
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) path += `M${x} ${y}h1v1h-1z`;
    return { path, size };
  }, [url]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }
  return (
    <section className={`${cardCls} text-center`}>
      <p className="text-lg text-white">Friends scan this to sign and join you.</p>
      <svg role="img" aria-label="QR code for your party's link" viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} shapeRendering="crispEdges" className="mx-auto mt-3 w-full max-w-60 rounded-lg bg-white">
        <path d={qr.path} fill="#0B0F14" />
      </svg>
      <button type="button" className={`mt-4 gap-2 ${ghostCls}`} onClick={copy}>
        {copied === "copied" ? <Check aria-hidden className="h-5 w-5" /> : <Copy aria-hidden className="h-5 w-5" />} {copied === "copied" ? "Link copied" : "Copy link"}
      </button>
      <p role="status" className="sr-only">{copied === "copied" ? "Link copied." : ""}</p>
      {copied === "failed" && <p className="mt-2 break-all text-sm text-[#ECECEC]">Your phone wouldn&apos;t copy it. Here&apos;s the link: {url}</p>}
    </section>
  );
}
