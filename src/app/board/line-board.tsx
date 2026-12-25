"use client";

import { useEffect, useState, useTransition } from "react";
import { Users } from "lucide-react";
import { MAX_PLAYERS } from "@/lib/line/join";
import { QUEUE_TITLE } from "@/lib/line/wording";
import type { Board, BoardParty } from "@/lib/line/store";
import { readBoard, runLine } from "./actions";

/**
 * Three sizes, and no others: big for the two boxes, medium for slots, names, and the title, and small for everything else.
 * On a TV they follow the screen, so 1080p and 4K look the same. Medium is as big as five across allows:
 * 11.15 is "20.", a gap, and 12 wide capitals in Saira, in letter heights, and the 19vh is every margin and gap along a row.
 */
const BIG = "text-[1.75rem] font-bold leading-none lg:text-[5.8vh]";
const MEDIUM = "text-[length:min(1.5rem,calc((100cqw-3.75rem)/11.15))] font-semibold leading-tight lg:text-[length:min(3.2vh,calc((100cqw-19vh)/55.75))]";
const SMALL = "text-sm leading-tight lg:text-[2.4vh]";
const btn = "min-h-11 rounded-lg border border-[#41C8F5]/70 px-4 py-2 text-base font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10 disabled:opacity-60";

export default function LineBoard({ event, first, crew }: { event: { code: string; name: string }; first: Board; /** The test buttons. A real TV never has them. */ crew: boolean }) {
  const [now, setNow] = useState(first);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (pending) return;
    let stop = false;
    const timer = setInterval(async () => {
      const next = await readBoard(event.code).catch(() => null);
      if (!stop && next) setNow(next);
    }, 4000);
    return () => { stop = true; clearInterval(timer); };
  }, [event.code, pending]);

  const run = (what: Parameters<typeof runLine>[1]) => start(async () => {
    setFailed(false);
    const next = await runLine(event.code, what).catch(() => null);
    if (next) setNow(next);
    else setFailed(true);
  });

  return (
    <div className="p-4 [container-type:inline-size] lg:px-[3vh] lg:py-[2.6vh]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h1 className={`${MEDIUM} text-white`}>{QUEUE_TITLE}</h1>
        {now.later.players > 0 && <p className={`${SMALL} font-semibold text-[#ECECEC]`}>{now.later.players} more in the queue after On Deck 2.</p>}
      </div>
      <Box title="On Deck 1" says={["You're next.", "Head to the gate."]} game={now.ready} tone="border-green-400 text-green-400" />
      <Box title="On Deck 2" says={["You're after them.", "Stay close."]} game={now.onDeck} tone="border-amber-400 text-amber-400" />

      {crew && <div className="mt-8 rounded-lg border border-dashed border-white/30 p-4 text-sm text-gray-300">
        <p className="font-semibold text-white">Preview only: crew buttons, for {event.name}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className={btn} disabled={pending} onClick={() => run("in")}>On Deck 1 goes in</button>
          <button type="button" className={btn} disabled={pending} onClick={() => run("ten")}>Add 10 made-up players</button>
          <button type="button" className={btn} disabled={pending} onClick={() => run("six")}>Add a made-up party of 6</button>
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
function Box({ title, says, game, tone }: { title: string; says: [string, string]; game: BoardParty[]; tone: string }) {
  const taken = new Map(game.flat().map((p) => [p.slot, p.name]));
  const last = Math.max(0, ...taken.keys());
  const open = MAX_PLAYERS - taken.size;
  const parties = game.filter((p) => p.length > 1).map((p) => ({ size: p.length, first: p[0].slot, last: p[p.length - 1].slot }));
  return (
    <section className={`mt-4 rounded-2xl border-2 bg-[#1A2129] p-4 lg:mt-[1.4vh] lg:rounded-[1.8vh] lg:border-[0.3vh] lg:px-[1.8vh] lg:pb-[2vh] lg:pt-[1.5vh] ${tone.split(" ")[0]}`}>
      {/* Every line here keeps its height whatever it says, so nothing in the header moves as players come and go. */}
      <div className="flex items-center justify-between gap-x-3">
        <h2 className={`${BIG} shrink-0 ${tone.split(" ")[1]}`}>{title}</h2>
        <div className={`${SMALL} whitespace-nowrap text-right font-semibold text-white`}>
          <p><span className="max-sm:block">{says[0]}</span> <span className="max-sm:block">{says[1]}</span></p>
          {/* Reticle Red is too dark to read across a room on this background, so this is a brighter red. */}
          {open === 0
            ? <p className="font-extrabold text-[#FF4D4D]">FULL</p>
            : <p>{open} {open === 1 ? "slot" : "slots"} open</p>}
        </div>
      </div>
      <div className="relative mt-6 lg:mt-[2.9vh]">
        <ol className="grid auto-rows-[3rem] gap-y-6 lg:auto-rows-[5vh] lg:grid-cols-5 lg:gap-x-[2.2vh] lg:gap-y-[3.7vh]">
          {Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1).map((slot) => {
            const name = taken.get(slot);
            const starts = parties.find((p) => p.first === slot);
            return (
              <li key={slot} value={slot} className={`flex min-w-0 items-center rounded-lg px-3 lg:rounded-[0.8vh] lg:px-[0.6vh] ${name ? "bg-[#0B0F14]" : ""} ${slot > last ? "max-lg:hidden" : ""}`}>
                <span className={`flex w-full min-w-0 gap-[0.35em] ${MEDIUM}`}>
                  <span className="w-[1.6em] shrink-0 text-right tabular-nums text-gray-300">{slot}.</span>
                  {starts && <span className="sr-only">Party of {starts.size}:</span>}
                  {name
                    // Too long for the slot gets cut short with dots, never made smaller. A last initial always stays.
                    ? <span className="flex min-w-0 text-white"><span className="truncate">{name.replace(/ \S\.$/, "")}</span><span className="shrink-0 whitespace-pre">{/ \S\.$/.exec(name)?.[0]}</span></span>
                    : <span className="font-normal text-gray-400">Open</span>}
                </span>
              </li>
            );
          })}
        </ol>
        <Outlines parties={parties} columns={5} rows={4} className="max-lg:hidden" />
        {last > 0 && <Outlines parties={parties} columns={1} rows={last} className="lg:hidden" />}
      </div>
      {last === 0 && <p className={`${SMALL} text-gray-300 lg:hidden`}>Nobody yet.</p>}
    </section>
  );
}

/**
 * One blue line around each party. It lies over the slots and measures in slots, half a gap past them on every side.
 * A party that runs onto the next row keeps one line around all of it. When its two rows don't touch,
 * the line is left open at the edge where it carries on, and both parts say which party they are.
 */
function Outlines({ parties, columns, rows, className }: { parties: { size: number; first: number; last: number }[]; columns: number; rows: number; className: string }) {
  // How far the line stays inside its own half of the gap, so two parties side by side never share one.
  const dx = columns > 1 ? 0.02 : 0.008;
  const dy = 0.1;
  const drawn = parties.map((p) => {
    const [r0, c0] = [Math.floor((p.first - 1) / columns), (p.first - 1) % columns];
    const [r1, c1] = [Math.floor((p.last - 1) / columns), (p.last - 1) % columns];
    const [left, top, right, bottom] = [c0 + dx, r0 + dy, c1 + 1 - dx, r1 + 1 - dy];
    const edge = columns - dx;
    if (r0 === r1) return { ...p, line: `M${left} ${top}H${right}V${bottom}H${left}Z`, tags: [[left, top]] };
    if (r1 === r0 + 1 && c1 < c0)
      return { ...p, line: `M${columns} ${top}H${left}V${r0 + 1 - dy}H${columns}M0 ${r1 + dy}H${right}V${bottom}H0`, tags: [[left, top], [dx, r1 + dy]] };
    return { ...p, line: `M${left} ${top}H${edge}V${r1 - dy}H${right}V${bottom}H${dx}V${r0 + 1 + dy}H${left}Z`, tags: [[left, top]] };
  });
  return (
    <div aria-hidden className={`pointer-events-none absolute -inset-y-3 inset-x-0 max-lg:-inset-x-2 lg:-inset-x-[1.1vh] lg:-inset-y-[1.85vh] ${className}`}>
      <svg viewBox={`0 0 ${columns} ${rows}`} preserveAspectRatio="none" className="absolute h-full w-full overflow-visible">
        {drawn.map((p) => <path key={p.first} d={p.line} fill="none" stroke="#41C8F5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="[stroke-width:4px] lg:[stroke-width:0.55vh]" />)}
      </svg>
      {drawn.flatMap((p) => p.tags.map(([x, y]) => (
        <span key={`${p.first} ${x}`} style={{ left: `${(x / columns) * 100}%`, top: `${(y / rows) * 100}%` }}
          className={`absolute ml-3 flex -translate-y-1/2 items-center gap-1 rounded bg-[#41C8F5] px-1.5 font-bold text-[#0B0F14] lg:ml-[1.2vh] lg:rounded-[0.4vh] lg:px-[0.7vh] ${SMALL}`}>
          <Users className="h-[1em] w-[1em]" /> Party of {p.size}
        </span>
      )))}
    </div>
  );
}
