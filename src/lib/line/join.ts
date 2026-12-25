import { checkHandle } from "@/lib/waiver/handle";
import type { Player } from "@/lib/waiver/waiver";
import { normalizePhone } from "./phone";
import type { Ask } from "./teams";

/** What the waivers hand to the line: everyone they cover, so the phone can say who's playing. */
export type WaiverPlayer = { waiverIds: string[]; players: Player[]; mobile: string };

export const MAX_PLAYERS = 20;

/** How the player said yes to texts. null means they didn't. */
export type ConsentSource = "box" | "notice" | null;

export type JoinInput = {
  waiverIds: string[];
  /** The ids of the players who are playing this time. */
  playing: string[];
  /** Handles or nicknames typed on this screen, by player id. An empty one takes it off. Nobody here means nothing changed. */
  handles?: Record<string, string>;
  mobile: string;
  consent: ConsentSource;
  /** Minutes before their game they'd like the first text. */
  headsUp?: number | null;
  /** Same team or against each other, for a family in a queue with teams. */
  sides?: Ask | null;
};

export type FieldErrors = Partial<Record<"playing" | "sides" | "mobile", string>>;

/** Problems with what was typed, by player id. */
export function checkHandles(typed: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(typed).flatMap(([id, handle]) => { const wrong = checkHandle(handle); return wrong ? [[id, wrong]] : []; }));
}

/** size is how many are in a game. */
export function checkJoin(input: { playing: number; mobile: string }, size = MAX_PLAYERS): FieldErrors {
  const errors: FieldErrors = {};
  if (input.playing < 1) errors.playing = "Check at least one player.";
  else if (input.playing > size) errors.playing = `One game holds ${size} players. Uncheck ${input.playing - size}.`;
  if (!input.mobile.trim()) errors.mobile = "Enter a mobile number.";
  else if (!normalizePhone(input.mobile)) errors.mobile = "Check the number. It needs 10 digits, starting with a real area code.";
  return errors;
}
