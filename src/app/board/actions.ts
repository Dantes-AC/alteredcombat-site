"use server";

import { addMadeUp, board, clearLine, goIn, type Board } from "@/lib/line/store";
import { ownerOnly, previewOnly } from "@/lib/waiver/store/guard";
import { currentEvent } from "@/lib/waiver/store/store";

export async function readBoard(eventCode: string): Promise<Board | null> {
  previewOnly();
  const event = await currentEvent(String(eventCode));
  return event && board(event);
}

/** Crew buttons. They move to the crew's own page, behind the login, before anything goes live. */
export async function runLine(eventCode: string, what: "in" | "ten" | "six" | "pairs" | "one" | "clear"): Promise<Board | null> {
  await ownerOnly();
  previewOnly();
  const event = await currentEvent(String(eventCode));
  if (!event) return null;
  if (what === "in") await goIn(event);
  else if (what === "clear") await clearLine(event);
  else if (what === "ten" || what === "six" || what === "pairs" || what === "one") await addMadeUp(event, what);
  return board(event);
}
