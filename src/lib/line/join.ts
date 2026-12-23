import { normalizePhone } from "./phone";

/** What the waiver hands to the line. */
export type WaiverPlayer = { firstName: string; lastInitial: string; mobile: string };

/** Made-up player, used until the new waiver feeds this screen. */
export const SAMPLE_PLAYER: WaiverPlayer = { firstName: "Sam", lastInitial: "P", mobile: "(602) 555-0123" };

export const MAX_PLAYERS = 20;

/** How the player said yes to texts. null means they didn't. */
export type ConsentSource = "box" | "notice" | null;

export type JoinInput = {
  firstName: string;
  lastInitial: string;
  players: number;
  mobile: string;
  consent: ConsentSource;
};

export type FieldErrors = Partial<Record<"firstName" | "lastInitial" | "players" | "mobile", string>>;

export function checkJoin(input: JoinInput): FieldErrors {
  const errors: FieldErrors = {};
  const first = input.firstName.trim();
  if (!first || first.length > 40) errors.firstName = "Enter a first name.";
  if (!/^\p{L}$/u.test(input.lastInitial.trim())) errors.lastInitial = "Enter one letter.";
  if (!Number.isInteger(input.players) || input.players < 1 || input.players > MAX_PLAYERS)
    errors.players = `Enter 1 to ${MAX_PLAYERS} players.`;
  if (!input.mobile.trim()) errors.mobile = "Enter a mobile number.";
  else if (!normalizePhone(input.mobile)) errors.mobile = "Check the number. It needs 10 digits, starting with a real area code.";
  return errors;
}
