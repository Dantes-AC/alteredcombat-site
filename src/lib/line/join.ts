import type { Player } from "@/lib/waiver/waiver";
import { normalizePhone } from "./phone";

/** What the waivers hand to the line: everyone they cover, so the phone can say who's playing. */
export type WaiverPlayer = { waiverIds: string[]; players: Player[]; mobile: string };

export const MAX_PLAYERS = 20;

/** How the player said yes to texts. null means they didn't. */
export type ConsentSource = "box" | "notice" | null;

export type JoinInput = {
  waiverIds: string[];
  /** The ids of the players who are playing this time. */
  playing: string[];
  mobile: string;
  consent: ConsentSource;
};

export type FieldErrors = Partial<Record<"playing" | "mobile", string>>;

export function checkJoin(input: { playing: number; mobile: string }): FieldErrors {
  const errors: FieldErrors = {};
  if (input.playing < 1) errors.playing = "Check at least one player.";
  else if (input.playing > MAX_PLAYERS) errors.playing = `One game holds ${MAX_PLAYERS} players. Uncheck ${input.playing - MAX_PLAYERS}.`;
  if (!input.mobile.trim()) errors.mobile = "Enter a mobile number.";
  else if (!normalizePhone(input.mobile)) errors.mobile = "Check the number. It needs 10 digits, starting with a real area code.";
  return errors;
}
