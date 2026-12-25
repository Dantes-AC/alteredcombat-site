"use server";

import { pickQueue } from "@/lib/line/activations";
import { addMadeUp, board, clearLine, goIn, type Board } from "@/lib/line/store";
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
