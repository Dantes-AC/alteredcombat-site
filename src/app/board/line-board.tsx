"use client";

import { useEffect, useState, useTransition, type CSSProperties } from "react";
import type { Kind } from "@/lib/line/activations";
import { PARTY_STRENGTH, partyColor, TEAM_COLORS } from "@/lib/line/party-colors";
import { ACROSS } from "@/lib/line/seats";
import type { Board, BoardParty } from "@/lib/line/store";
import { readBoard, runLine, swapPlayers } from "./actions";

/**
 * Three sizes, and no others: big for the two boxes, medium for slots, names, and the title, and small for everything else.
 * On a TV they follow the screen, 76, 38, and 32 px on a 1920x1080 one, so a 4K one looks the same.
 * Numbers and names are Saira at 82% of its usual width there, so 12 wide capitals fit five across without going smaller.
 */
const BIG = "text-[1.75rem] font-bold leading-none lg:text-[7.04vh]";
const MEDIUM = "text-[length:min(1.5rem,calc((100cqw-5.5rem)/10.6))] font-semibold leading-tight lg:text-[length:min(3.52vh,2.05cqw)]";
const SMALL = "text-sm leading-tight lg:text-[2.96vh] lg:leading-[4.07vh]";
const btn = "min-h-11 rounded-lg border border-[#41C8F5]/70 px-4 py-2 text-base font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10 disabled:opacity-60";

export default function LineBoard({ event, kind, title, first, crew, strength = PARTY_STRENGTH }: { event: { code: string; name: string }; /** Which activation's queue this board shows, and what it says at the top. */ kind: Kind; title: string; first: Board; /** The test buttons. A real TV never has them. */ crew: boolean; /** Preview only: another strength for the party colors, to compare. */ strength?: number }) {
  const [now, setNow] = useState(first);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (pending) return;
    let stop = false;
    const timer = setInterval(async () => {
      const next = await readBoard(event.code, kind).catch(() => null);
      if (!stop && next) setNow(next);
    }, 4000);
    return () => { stop = true; clearInterval(timer); };
  }, [event.code, kind, pending]);

  const run = (what: Parameters<typeof runLine>[2]) => start(async () => {
    setFailed(false);
    const next = await runLine(event.code, kind, what).catch(() => null);
    if (next) setNow(next);
    else setFailed(true);
  });

  return (
    <div className="p-4 [container-type:inline-size] lg:px-[2.78vh] lg:pb-[1.4vh] lg:pt-[2.2vh]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 lg:px-[1.95vh]">
        <h1 className={`${MEDIUM} font-bold text-white lg:leading-[4.07vh]`}>{title}</h1>
        {now.later.players > 0 && <p className={`${SMALL} text-[#DADDE1]`}>{now.later.players} more in the queue after On Deck 2.</p>}
      </div>
      <Box title="On Deck 1" says={["You're next.", "Head to the gate."]} game={now.ready} size={now.size} red={now.red} strength={strength} tone="border-green-400 text-green-400" />
      <Box title="On Deck 2" says={["You're after them.", "Stay close."]} game={now.onDeck} size={now.size} red={now.red} strength={strength} tone="border-amber-400 text-amber-400" />

      {crew && <div className="mt-8 rounded-lg border border-dashed border-white/30 p-4 text-sm text-gray-300">
        <p className="font-semibold text-white">Preview only: crew buttons, for {event.name}, {title}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className={btn} disabled={pending} onClick={() => run("in")}>On Deck 1 goes in</button>
          <button type="button" className={btn} disabled={pending} onClick={() => run("ten")}>Add 10 made-up players</button>
          {now.size >= 6 && <button type="button" className={btn} disabled={pending} onClick={() => run("six")}>Add a made-up party of 6</button>}
          <button type="button" className={btn} disabled={pending} onClick={() => run("pairs")}>Add 10 made-up parties of 2</button>
          <button type="button" className={btn} disabled={pending} onClick={() => run("one")}>Add 1 made-up player</button>
          <button type="button" className={btn} disabled={pending} onClick={() => run("clear")}>Clear the queue</button>
        </div>
        {now.red !== undefined && <Swap board={now} red={now.red} pending={pending} onSwap={(deck, a, b) => start(async () => {
          setFailed(false);
          const next = await swapPlayers(event.code, kind, deck, a, b).catch(() => null);
          if (next) setNow(next);
          else setFailed(true);
        })} />}
        {failed && <p role="alert" className="mt-2 text-[#FF8A8A]">That didn&apos;t work. Try again.</p>}
        <p className="mt-3">
          Nothing is really sent. Someone who says yes to texts would get two at most: a heads-up at the time they picked, or at On Deck 2 if that&apos;s sooner,
          and one when they move into On Deck 1. Made-up players pick 30 minutes.
          <br />Got their heads-up: {now.texted.headsUp.join(", ") || "nobody"}
          <br />Texted for On Deck 1: {now.texted.deck1.join(", ") || "nobody"}
          <br />Average game right now: {now.average} minutes
        </p>
        <p className="mt-3"><a className="text-[#41C8F5] underline" href={`/play?e=${event.code}`}>Join the queue as a player</a></p>
      </div>}
    </div>
  );
}

type Trade = { slot: number; name: string | null };
/** Two players trade teams, or one takes an open slot on the other team. Everyone else stays where they are. */
function Swap({ board, red, pending, onSwap }: { board: Board; red: number; pending: boolean; onSwap: (deck: 1 | 2, a: { slot: number; name: string }, b: Trade) => void }) {
  const [deck, setDeck] = useState<1 | 2>(1);
  const [picked, setPicked] = useState({ red: "", blue: "" });
  const game = (deck === 1 ? board.ready : board.onDeck).flatMap((p) => p.players).sort((a, b) => a.slot - b.slot);
  const side = (from: number, to: number): Trade[] => {
    const open = Array.from({ length: to - from + 1 }, (_, i) => from + i).find((slot) => !game.some((p) => p.slot === slot));
    return [...game.filter((p) => p.slot >= from && p.slot <= to), ...(open ? [{ slot: open, name: null }] : [])];
  };
  const [reds, blues] = [side(1, red), side(red + 1, board.size)];
  const value = (t: Trade) => `${t.slot} ${t.name ?? ""}`;
  const [a, b] = [reds.find((t) => value(t) === picked.red), blues.find((t) => value(t) === picked.blue)];
  const cls = "min-h-11 rounded-lg border border-white/30 bg-[#0B0F14] px-3 text-base text-white";
  const list = (team: "red" | "blue", from: Trade[]) => (
    <label className="flex items-center gap-2">
      <span className="font-semibold text-white">{team === "red" ? "Red" : "Blue"}</span>
      <select className={cls} value={from.some((t) => value(t) === picked[team]) ? picked[team] : ""} onChange={(e) => setPicked({ ...picked, [team]: e.target.value })}>
        <option value="">Pick one</option>
        {from.map((t) => <option key={t.slot} value={value(t)}>{t.slot}. {t.name ?? "Open slot"}</option>)}
      </select>
    </label>
  );
  return (
    <fieldset className="mt-4 flex flex-wrap items-center gap-3">
      <legend className="mb-2 font-semibold text-white">Swap two players&apos; teams</legend>
      <select aria-label="Which game" className={cls} value={deck} onChange={(e) => { setDeck(e.target.value === "1" ? 1 : 2); setPicked({ red: "", blue: "" }); }}>
        <option value={1}>On Deck 1</option>
        <option value={2}>On Deck 2</option>
      </select>
      {list("red", reds)}
      {list("blue", blues)}
      <button type="button" className={btn} disabled={pending || !a || !b || (a.name === null && b.name === null)} onClick={() => {
        if (!a || !b) return;
        if (a.name !== null) onSwap(deck, { slot: a.slot, name: a.name }, b);
        else if (b.name !== null) onSwap(deck, { slot: b.slot, name: b.name }, a);
        setPicked({ red: "", blue: "" });
      }}>Swap</button>
    </fieldset>
  );
}

/** Sized to the height of the screen, so both games fit on a TV with nothing to scroll. On a phone it's one name to a line. */
function Box({ title, says, game, size, red, strength, tone }: { title: string; says: [string, string]; game: BoardParty[]; size: number; /** How many slots are red, in a game with teams. */ red?: number; strength: number; tone: string }) {
  const taken = game.reduce((n, p) => n + p.players.length, 0);
  const open = size - taken;
  const halves = red === undefined ? [{ team: null, from: 0, slots: size }] : [{ team: "red" as const, from: 0, slots: red }, { team: "blue" as const, from: red, slots: size - red }];
  // Both halves have the same columns. A game with fewer than five to a side fills the row on its own.
  const across = Math.min(halves[0].slots, ACROSS);
  return (
    <section className={`mt-4 rounded-2xl border-2 bg-[#151B22] p-4 lg:mt-[1.9vh] lg:rounded-[1.67vh] lg:border-[0.28vh] lg:px-[2.5vh] lg:pb-[1.7vh] lg:pt-[1.3vh] ${red === undefined ? "" : "lg:pl-[1.5vh]"} ${tone.split(" ")[0]}`}>
      {/* Every line here keeps its height whatever it says, so nothing in the header moves as players come and go. */}
      <div className="flex items-center justify-between gap-x-3">
        <h2 className={`${BIG} shrink-0 ${tone.split(" ")[1]}`}>{title}</h2>
        <div className={`${SMALL} whitespace-nowrap text-right font-medium text-white`}>
          <p><span className="max-sm:block">{says[0]}</span> <span className="max-sm:block">{says[1]}</span></p>
          {/* Reticle Red is too dark to read across a room on this background, so this is a brighter red. */}
          {open === 0
            ? <p className="font-extrabold text-[#FF4D4D]">FULL</p>
            : <p>{open} {open === 1 ? "slot" : "slots"} open</p>}
        </div>
      </div>
      <div className="mt-4 lg:mt-[1.3vh]">
        {halves.map(({ team, from, slots }) => (
          <div key={from} className={team ? `flex gap-3 lg:gap-[1.3vh] ${from > 0 ? "mt-4 border-t-2 border-white/25 pt-4 lg:mt-[1.1vh] lg:border-t-[0.19vh] lg:pt-[1.1vh]" : ""} ${taken === 0 ? "max-lg:hidden" : ""}` : ""}>
            {team && <h3 className={`${MEDIUM} shrink-0 rotate-180 text-center font-extrabold uppercase tracking-[0.08em] [writing-mode:vertical-rl] max-lg:min-h-20`} style={{ color: TEAM_COLORS[team], fontWeight: 800 }}>{team}</h3>}
            <Slots game={game} from={from} slots={slots} across={across} strength={strength} teams={team !== null} />
          </div>
        ))}
      </div>
      {taken === 0 && <p className={`${SMALL} text-gray-300 lg:hidden`}>Nobody yet.</p>}
    </section>
  );
}

/** The slots after from: a whole game, or one team's half of it. A party on both teams has a block in each half, in one color. */
function Slots({ game, from, slots, across, strength, teams }: { game: BoardParty[]; from: number; slots: number; across: number; strength: number; teams: boolean }) {
  const taken = new Map<number, Slot>();
  // On a phone the slots run down in one list, with each party's together. That's the order here.
  let down = 0;
  const here = game.map((p) => ({ ...p, size: p.players.length, players: p.players.map((x) => ({ ...x, slot: x.slot - from })).filter((x) => x.slot >= 1 && x.slot <= slots).sort((a, b) => a.slot - b.slot) })).filter((p) => p.players.length > 0);
  for (const { players, size, color } of here.sort((a, b) => a.players[0].slot - b.players[0].slot))
    for (const { name, slot } of players)
      taken.set(slot, { name, party: players.map((p) => p.slot), size, color: color === null ? null : partyColor(color, strength), down: (down += 1) });
  return (
    <ol style={{ "--across": across } as CSSProperties} className={`grid min-w-0 flex-1 auto-rows-[3rem] gap-y-[var(--gy)] [--gx:0px] [--gy:0.5rem] [--r:0.625rem] lg:grid-cols-[repeat(var(--across),minmax(0,1fr))] lg:gap-x-[var(--gx)] lg:[--gx:0.74vh] lg:[--r:1.11vh] ${teams ? "lg:auto-rows-[6.6vh] lg:[--gy:0.74vh]" : "lg:auto-rows-[7.04vh] lg:[--gy:0.93vh]"}`}>
      {Array.from({ length: slots }, (_, i) => i + 1).map((slot) => {
        const here = taken.get(slot);
        return (
          <li key={slot} value={slot + from} style={{ "--down": here?.down ?? slots } as CSSProperties}
            className={`relative flex min-w-0 items-center px-3 max-lg:[order:var(--down)] lg:pl-[1.3vh] lg:pr-[0.6vh] ${here ? (here.color ? "" : "rounded-[var(--r)] bg-[#0B0F14]") : "rounded-[var(--r)] border-2 border-dashed border-white/25 max-lg:hidden lg:border-[0.19vh]"}`}>
            {here?.color && <Block slot={slot} party={here.party} color={here.color} />}
            <span className={`relative z-10 flex w-full min-w-0 items-baseline gap-[0.3em] lg:[font-stretch:82%] ${MEDIUM}`}>
              <span className={`w-[1.6em] shrink-0 text-right tabular-nums lg:w-[1.32em] ${here ? "text-white" : "font-normal text-gray-400"}`}>{slot + from}.</span>
              {here && here.size > 1 && here.party[0] === slot && <span className="sr-only">Party of {here.size}:</span>}
              {here
                // Too long for the slot gets cut short with dots, never made smaller. A last initial always stays.
                ? <span className="flex min-w-0 text-white"><span className="truncate">{here.name.replace(/ \S\.$/, "")}</span><span className="shrink-0 whitespace-pre">{/ \S\.$/.exec(here.name)?.[0]}</span></span>
                : <span className="font-normal text-gray-400">Open</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

type Slot = { name: string; /** The party's slots here, lowest first. */ party: number[]; /** How many are in the whole party. */ size: number; /** Nobody shares one. Someone alone has none. */ color: string | null; down: number };

/**
 * One slot's share of its party's block: the slot itself, the gap to the next slot across and the next one down,
 * and a round inside corner wherever the block bends. Together they make one shape with no seams, and every corner the same.
 */
function Block({ slot, party, color }: { slot: number; party: number[]; color: string }) {
  const has = (across: number, by: number) => {
    const to = Math.floor((slot - 1) / ACROSS) * ACROSS + ((slot - 1) % ACROSS) + across + by * ACROSS + 1;
    const column = ((slot - 1) % ACROSS) + across;
    return column >= 0 && column < ACROSS && party.includes(to);
  };
  const i = party.indexOf(slot);
  const round = (up: boolean, down: boolean, left: boolean, right: boolean) =>
    [!up && !left, !up && !right, !down && !right, !down && !left].map((r) => (r ? "var(--r)" : "0")).join(" ");
  const [left, right, up, down] = [has(-1, 0), has(1, 0), has(0, -1), has(0, 1)];
  const bends = ([[-1, -1, left && up], [1, -1, right && up], [1, 1, right && down], [-1, 1, left && down]] as const).filter(([x, y, both]) => both && !has(x, y));
  const fill = { background: color };
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      <span className="absolute inset-0 lg:hidden" style={{ ...fill, borderRadius: round(i > 0, i < party.length - 1, false, false) }} />
      {i < party.length - 1 && <span className="absolute inset-x-0 -bottom-[calc(var(--gy)+1px)] h-[calc(var(--gy)+2px)] lg:hidden" style={fill} />}
      <span className="absolute inset-0 max-lg:hidden" style={{ ...fill, borderRadius: round(up, down, left, right) }} />
      {right && <span className="absolute inset-y-0 -right-[calc(var(--gx)+1px)] w-[calc(var(--gx)+2px)] max-lg:hidden" style={fill} />}
      {down && <span className="absolute inset-x-0 -bottom-[calc(var(--gy)+1px)] h-[calc(var(--gy)+2px)] max-lg:hidden" style={fill} />}
      {right && down && has(1, 1) && <span className="absolute -bottom-[calc(var(--gy)+1px)] -right-[calc(var(--gx)+1px)] h-[calc(var(--gy)+2px)] w-[calc(var(--gx)+2px)] max-lg:hidden" style={fill} />}
      {bends.map(([x, y]) => (
        <span key={`${x}${y}`} className="absolute h-[calc(var(--r)+1px)] w-[calc(var(--r)+1px)] max-lg:hidden"
          style={{
            // Starts a pixel inside the slot, so no line shows where they meet.
            [x < 0 ? "right" : "left"]: "calc(100% - 1px)", [y < 0 ? "bottom" : "top"]: "calc(100% - 1px)",
            background: `radial-gradient(circle at ${x < 0 ? "left" : "right"} ${y < 0 ? "top" : "bottom"}, transparent calc(var(--r) - 0.5px), ${color} calc(var(--r) + 0.5px))`,
          }} />
      ))}
    </span>
  );
}
