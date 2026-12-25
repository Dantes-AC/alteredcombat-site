"use client";

import { useEffect, useState, useTransition, type CSSProperties } from "react";
import { Users } from "lucide-react";
import { MAX_PLAYERS } from "@/lib/line/join";
import { QUEUE_TITLE } from "@/lib/line/wording";
import type { Board, BoardParty } from "@/lib/line/store";
import { readBoard, runLine } from "./actions";

const teko = "font-[family-name:var(--font-teko)] font-semibold leading-none";
const btn = "min-h-11 rounded-lg border border-[#41C8F5]/70 px-4 py-2 text-base font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10 disabled:opacity-60";

export default function LineBoard({ event, first }: { event: { code: string; name: string }; first: Board }) {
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
    <div className="p-4 lg:p-[2vh]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h1 className={`${teko} text-4xl text-white lg:text-[4.6vh]`}>{QUEUE_TITLE}</h1>
        {now.later.players > 0 && <p className="text-lg text-[#ECECEC] lg:text-[2.6vh]">{now.later.players} more in the queue after On Deck 2.</p>}
      </div>
      <Box title="On Deck 1" says={["You're next.", "Head to the gate."]} game={now.ready} tone="border-green-400 text-green-400" />
      <Box title="On Deck 2" says={["You're after them.", "Stay close."]} game={now.onDeck} tone="border-amber-400 text-amber-400" />

      <div className="mt-8 rounded-lg border border-dashed border-white/30 p-4 text-sm text-gray-300">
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
      </div>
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
    <section className={`mt-4 rounded-2xl border-2 bg-[#1A2129] p-4 lg:mt-[1.2vh] lg:px-[2.4vh] lg:py-[1.4vh] ${tone.split(" ")[0]}`}>
      {/* Every line here keeps its height whatever it says, so nothing in the header moves as players come and go. */}
      <div className="flex items-center justify-between gap-x-3">
        <h2 className={`${teko} shrink-0 text-4xl sm:text-5xl lg:text-[7vh] ${tone.split(" ")[1]}`}>{title}</h2>
        <div className="whitespace-nowrap text-right text-sm font-semibold leading-tight text-white sm:text-lg sm:leading-tight lg:text-[2.9vh] lg:leading-[3.5vh]">
          <p><span className="max-sm:block">{says[0]}</span> <span className="max-sm:block">{says[1]}</span></p>
          {/* Reticle Red is too dark to read across a room on this background, so this is a brighter red. */}
          {open === 0
            ? <p className="font-extrabold text-[#FF4D4D]">FULL</p>
            : <p>{open} {open === 1 ? "slot" : "slots"} open</p>}
        </div>
      </div>
      <div className="relative mt-6 lg:mt-[1.8vh]">
        <ol className="grid auto-rows-[3rem] gap-y-6 lg:auto-rows-[5vh] lg:grid-cols-5 lg:gap-x-[2.8vh] lg:gap-y-[3vh]">
          {Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1).map((slot) => {
            const name = taken.get(slot);
            const starts = parties.find((p) => p.first === slot);
            return (
              <li key={slot} value={slot} className={`flex min-w-0 items-center gap-3 rounded-lg px-3 lg:gap-[1.4vh] lg:px-[1.2vh] ${name ? "bg-[#0B0F14]" : ""} ${slot > last ? "max-lg:hidden" : ""}`}>
                <span className="w-7 shrink-0 text-right text-xl text-gray-300 lg:w-[3.6vh] lg:text-[2.8vh]">{slot}</span>
                {starts && <span className="sr-only">Party of {starts.size}:</span>}
                {name
                  ? <span className="min-w-0 flex-1 [container-type:inline-size]">
                      {/* As big as the slot allows. A handle always fits. A very long first name gets cut short, never the initial. */}
                      <span style={{ "--em": ems(name) } as CSSProperties}
                        className="flex font-semibold leading-tight text-white text-[length:clamp(1rem,calc(100cqw/var(--em)),1.5rem)] lg:text-[length:clamp(2.2vh,calc(100cqw/var(--em)),3.6vh)]">
                        <span className="truncate">{name.replace(/ \S\.$/, "")}</span><span className="shrink-0 whitespace-pre">{/ \S\.$/.exec(name)?.[0]}</span>
                      </span>
                    </span>
                  : <span className="text-lg text-gray-400 lg:text-[2.4vh]">Open</span>}
              </li>
            );
          })}
        </ol>
        <Outlines parties={parties} columns={5} rows={4} className="max-lg:hidden" />
        {last > 0 && <Outlines parties={parties} columns={1} rows={last} className="lg:hidden" />}
      </div>
      {last === 0 && <p className="text-lg text-gray-300 lg:hidden">Nobody yet.</p>}
    </section>
  );
}

/** About how wide a name is, in letter heights, a little on the wide side so it never touches the edge. */
const ems = (name: string) => [...name].reduce((n, c) => n + (/[MW@&%]/.test(c) ? 1 : /[ .'ijltfrI1!-]/.test(c) ? 0.42 : /[A-Z0-9_#~mw]/.test(c) ? 0.78 : /[a-z]/.test(c) ? 0.63 : 0.85), 0.1);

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
    <div aria-hidden className={`pointer-events-none absolute -inset-y-3 inset-x-0 max-lg:-inset-x-2 lg:-inset-x-[1.4vh] lg:-inset-y-[1.5vh] ${className}`}>
      <svg viewBox={`0 0 ${columns} ${rows}`} preserveAspectRatio="none" className="absolute h-full w-full overflow-visible">
        {drawn.map((p) => <path key={p.first} d={p.line} fill="none" stroke="#41C8F5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="[stroke-width:4px] lg:[stroke-width:0.55vh]" />)}
      </svg>
      {drawn.flatMap((p) => p.tags.map(([x, y]) => (
        <span key={`${p.first} ${x}`} style={{ left: `${(x / columns) * 100}%`, top: `${(y / rows) * 100}%` }}
          className="absolute ml-3 flex -translate-y-1/2 items-center gap-1 rounded bg-[#41C8F5] px-1.5 text-sm font-bold leading-snug text-[#0B0F14] lg:ml-[1.2vh] lg:px-[0.7vh] lg:text-[1.8vh]">
          <Users className="h-[1em] w-[1em]" /> Party of {p.size}
        </span>
      )))}
    </div>
  );
}
