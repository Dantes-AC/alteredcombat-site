"use server";

import { pickQueue } from "@/lib/line/activations";
import { addMadeUp, board, clearLine, goIn, swap, type Board } from "@/lib/line/store";
import { ownerOnly, previewOnly } from "@/lib/waiver/store/guard";
import { currentEvent } from "@/lib/waiver/store/store";

export async function readBoard(eventCode: string, asked: string): Promise<Board | null> {
  previewOnly();
  const event = await currentEvent(String(eventCode));
  const queue = event && pickQueue(event.activations, asked);
  return queue ? board(event, queue.kind) : null;
}

/** Crew buttons. They move to the crew's own page, behind the login, before anything goes live. */
export async function runLine(eventCode: string, asked: string, what: "in" | "ten" | "six" | "pairs" | "one" | "clear"): Promise<Board | null> {
  await ownerOnly();
  previewOnly();
  const event = await currentEvent(String(eventCode));
  const queue = event && pickQueue(event.activations, asked);
  if (!queue) return null;
  const { kind } = queue;
  if (what === "in") await goIn(event, kind);
  else if (what === "clear") await clearLine(event, kind);
  else if (what === "ten" || what === "six" || what === "pairs" || what === "one") await addMadeUp(event, kind, what);
  return board(event, kind);
}

/** Crew only: trades two players' teams in one game. Null when the board changed first and it didn't happen. */
export async function swapPlayers(eventCode: string, asked: string, deck: 1 | 2, a: { slot: number; name: string }, b: { slot: number; name: string | null }): Promise<Board | null> {
  await ownerOnly();
  previewOnly();
  const event = await currentEvent(String(eventCode));
  const queue = event && pickQueue(event.activations, asked);
  if (!queue || !(await swap(event, queue.kind, deck === 1 ? 1 : 2, { slot: Number(a.slot), name: String(a.name) }, { slot: Number(b.slot), name: b.name === null ? null : String(b.name) }))) return null;
  return board(event, queue.kind);
}
