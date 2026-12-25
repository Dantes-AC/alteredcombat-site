"use client";

import { useEffect, useState, useTransition, type CSSProperties } from "react";
import type { Kind } from "@/lib/line/activations";
import { PARTY_COLORS } from "@/lib/line/party-colors";
import { ACROSS } from "@/lib/line/seats";
import type { Board, BoardParty } from "@/lib/line/store";
import { readBoard, runLine } from "./actions";

/**
 * Three sizes, and no others: big for the two boxes, medium for slots, names, and the title, and small for everything else.
 * On a TV they follow the screen, 76, 38, and 32 px on a 1920x1080 one, so a 4K one looks the same.
 * Numbers and names are Saira at 82% of its usual width there, so 12 wide capitals fit five across without going smaller.
 */
const BIG = "text-[1.75rem] font-bold leading-none lg:text-[7.04vh]";
const MEDIUM = "text-[length:min(1.5rem,calc((100cqw-5.5rem)/10.6))] font-semibold leading-tight lg:text-[length:min(3.52vh,2.05cqw)]";
const SMALL = "text-sm leading-tight lg:text-[2.96vh] lg:leading-[4.07vh]";
const btn = "min-h-11 rounded-lg border border-[#41C8F5]/70 px-4 py-2 text-base font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10 disabled:opacity-60";

export default function LineBoard({ event, kind, title, first, crew }: { event: { code: string; name: string }; /** Which activation's queue this board shows, and what it says at the top. */ kind: Kind; title: string; first: Board; /** The test buttons. A real TV never has them. */ crew: boolean }) {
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
      <Box title="On Deck 1" says={["You're next.", "Head to the gate."]} game={now.ready} size={now.size} tone="border-green-400 text-green-400" />
      <Box title="On Deck 2" says={["You're after them.", "Stay close."]} game={now.onDeck} size={now.size} tone="border-amber-400 text-amber-400" />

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

/** Sized to the height of the screen, so both games fit on a TV with nothing to scroll. On a phone it's one name to a line. */
function Box({ title, says, game, size, tone }: { title: string; says: [string, string]; game: BoardParty[]; size: number; tone: string }) {
  const taken = new Map<number, Slot>();
  // On a phone the slots run down in one list, with each party's together. That's the order here.
  let down = 0;
  for (const { players, color } of [...game].sort((a, b) => a.players[0].slot - b.players[0].slot)) {
    const slots = players.map((p) => p.slot).sort((a, b) => a - b);
    for (const slot of slots)
      taken.set(slot, { name: players.find((p) => p.slot === slot)!.name, party: slots, color: color === null ? null : PARTY_COLORS[color], down: (down += 1) });
  }
  const open = size - taken.size;
  return (
    <section className={`mt-4 rounded-2xl border-2 bg-[#151B22] p-4 lg:mt-[1.9vh] lg:rounded-[1.67vh] lg:border-[0.28vh] lg:px-[2.5vh] lg:pb-[1.7vh] lg:pt-[1.3vh] ${tone.split(" ")[0]}`}>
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
      {/* A game of fewer than five fills the row on its own. */}
      <ol style={{ "--across": Math.min(size, ACROSS) } as CSSProperties} className="mt-4 grid auto-rows-[3rem] gap-y-[var(--gy)] [--gx:0px] [--gy:0.5rem] [--r:0.625rem] lg:mt-[1.3vh] lg:auto-rows-[7.04vh] lg:grid-cols-[repeat(var(--across),minmax(0,1fr))] lg:gap-x-[var(--gx)] lg:[--gx:0.74vh] lg:[--gy:0.93vh] lg:[--r:1.11vh]">
        {Array.from({ length: size }, (_, i) => i + 1).map((slot) => {
          const here = taken.get(slot);
          return (
            <li key={slot} value={slot} style={{ "--down": here?.down ?? size } as CSSProperties}
              className={`relative flex min-w-0 items-center px-3 max-lg:[order:var(--down)] lg:pl-[1.3vh] lg:pr-[0.6vh] ${here ? (here.color ? "" : "rounded-[var(--r)] bg-[#0B0F14]") : "rounded-[var(--r)] border-2 border-dashed border-white/25 max-lg:hidden lg:border-[0.19vh]"}`}>
              {here?.color && <Block slot={slot} party={here.party} color={here.color} />}
              <span className={`relative z-10 flex w-full min-w-0 items-baseline gap-[0.3em] lg:[font-stretch:82%] ${MEDIUM}`}>
                <span className={`w-[1.6em] shrink-0 text-right tabular-nums lg:w-[1.32em] ${here ? "text-white" : "font-normal text-gray-400"}`}>{slot}.</span>
                {here && here.party.length > 1 && here.party[0] === slot && <span className="sr-only">Party of {here.party.length}:</span>}
                {here
                  // Too long for the slot gets cut short with dots, never made smaller. A last initial always stays.
                  ? <span className="flex min-w-0 text-white"><span className="truncate">{here.name.replace(/ \S\.$/, "")}</span><span className="shrink-0 whitespace-pre">{/ \S\.$/.exec(here.name)?.[0]}</span></span>
                  : <span className="font-normal text-gray-400">Open</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {taken.size === 0 && <p className={`${SMALL} text-gray-300 lg:hidden`}>Nobody yet.</p>}
    </section>
  );
}

type Slot = { name: string; /** Everyone in the party's slots, lowest first. */ party: number[]; /** Nobody shares one. Someone alone has none. */ color: string | null; down: number };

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
