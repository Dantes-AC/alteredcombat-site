"use client";

import { useEffect, useState, useTransition } from "react";
import { Users } from "lucide-react";
import { MAX_PLAYERS } from "@/lib/line/join";
import type { Board, BoardUnit } from "@/lib/line/store";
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
    <div className="mx-auto max-w-[110rem] p-4 lg:p-8">
      <h1 className={`${teko} text-4xl text-white lg:text-6xl`}>Laser Tag Line</h1>
      <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:gap-8">
        <Box title="Ready-Up" says="You're up. Head to the check-in." game={now.ready} tone="border-green-400 text-green-400" />
        <Box title="On-Deck" says="You're next. Stay close." game={now.onDeck} tone="border-amber-400 text-amber-400" />
      </div>
      {now.later.players > 0 && (
        <p className="mt-4 text-xl text-[#ECECEC] lg:text-3xl">
          {now.later.players} more in line after On-Deck.
        </p>
      )}

      <div className="mt-8 rounded-lg border border-dashed border-white/30 p-4 text-sm text-gray-300">
        <p className="font-semibold text-white">Preview only: crew buttons, for {event.name}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className={btn} disabled={pending} onClick={() => run("call")}>Call the next game</button>
          <button type="button" className={btn} disabled={pending} onClick={() => run("ten")}>Add 10 made-up players</button>
          <button type="button" className={btn} disabled={pending} onClick={() => run("six")}>Add a made-up party of 6</button>
          <button type="button" className={btn} disabled={pending} onClick={() => run("one")}>Add 1 made-up player</button>
          <button type="button" className={btn} disabled={pending} onClick={() => run("clear")}>Clear the line</button>
        </div>
        {failed && <p role="alert" className="mt-2 text-[#FF8A8A]">That didn&apos;t work. Try again.</p>}
        {now.ready.length > 0 && (
          <p className="mt-3">
            Nothing is really sent. Everyone in Ready-Up who said yes would get their text at the same moment: {now.wouldText.join(", ") || "nobody"}
            {now.noTexts.length > 0 && <><br />Said no to texts: {now.noTexts.join(", ")}</>}
          </p>
        )}
        <p className="mt-3"><a className="text-[#41C8F5] underline" href={`/play?e=${event.code}`}>Join the line as a player</a></p>
      </div>
    </div>
  );
}

function Box({ title, says, game, tone }: { title: string; says: string; game: BoardUnit[]; tone: string }) {
  const open = MAX_PLAYERS - game.reduce((n, u) => n + u.players, 0);
  return (
    <section className={`rounded-2xl border-2 bg-[#1A2129] p-4 lg:p-6 ${tone.split(" ")[0]}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className={`${teko} text-5xl lg:text-7xl ${tone.split(" ")[1]}`}>{title}</h2>
        <p className="text-lg text-[#ECECEC] lg:text-2xl">{says}</p>
      </div>
      <ol className="mt-3 flex flex-wrap gap-2 lg:gap-3">
        {game.map((u) => (
          <li key={u.key} className={u.group ? "w-full rounded-xl border-2 border-[#41C8F5] p-2 lg:p-3" : "contents"}>
            {u.group && (
              <p className="mb-2 flex items-center gap-2 text-base font-semibold text-[#41C8F5] lg:text-xl">
                <Users aria-hidden className="h-5 w-5" /> Party of {u.players}, {u.from === u.to ? `slot ${u.from}` : `slots ${u.from} to ${u.to}`}
              </p>
            )}
            <ul className="flex flex-wrap gap-2 lg:gap-3">
              {u.parties.map((p, i) => (
                <li key={i} className="rounded-lg bg-[#0B0F14] px-3 py-2 text-xl font-semibold text-white lg:px-4 lg:text-3xl">
                  {p.name}{p.players > 1 && <span className="ml-2 font-normal text-gray-300">x{p.players}</span>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-lg text-gray-300 lg:text-2xl">{game.length === 0 ? "Nobody yet." : open === 0 ? "Full." : `${open} open ${open === 1 ? "slot" : "slots"}.`}</p>
    </section>
  );
}
