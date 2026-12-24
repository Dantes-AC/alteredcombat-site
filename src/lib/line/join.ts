import { normalizePhone } from "./phone";

/** What the waivers hand to the line. covers is how many people they cover, which caps the group. */
export type WaiverPlayer = { waiverIds: string[]; firstName: string; lastInitial: string; mobile: string; covers: number };

export const MAX_PLAYERS = 20;

/** How the player said yes to texts. null means they didn't. */
export type ConsentSource = "box" | "notice" | null;

export type JoinInput = {
  waiverIds: string[];
  firstName: string;
  lastInitial: string;
  players: number;
  mobile: string;
  covers: number;
  consent: ConsentSource;
};

export type FieldErrors = Partial<Record<"firstName" | "lastInitial" | "players" | "mobile", string>>;

export function checkJoin(input: Omit<JoinInput, "waiverIds" | "consent">): FieldErrors {
  const errors: FieldErrors = {};
  const first = input.firstName.trim();
  if (!first || first.length > 40) errors.firstName = "Enter a first name.";
  if (!/^\p{L}$/u.test(input.lastInitial.trim())) errors.lastInitial = "Enter one letter.";
  const most = Math.min(MAX_PLAYERS, input.covers);
  if (!Number.isInteger(input.players) || input.players < 1) errors.players = "Enter at least 1 player.";
  else if (input.players > most)
    errors.players = `Your waiver covers ${most} ${most === 1 ? "player" : "players"}. Anyone else needs a waiver first.`;
  if (!input.mobile.trim()) errors.mobile = "Enter a mobile number.";
  else if (!normalizePhone(input.mobile)) errors.mobile = "Check the number. It needs 10 digits, starting with a real area code.";
  return errors;
}
