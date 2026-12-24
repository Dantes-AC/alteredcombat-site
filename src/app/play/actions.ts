"use server";

import { checkJoin, hasWaiver, type FieldErrors, type JoinInput } from "@/lib/line/join";
import { normalizePhone } from "@/lib/line/phone";
import { CONSENT_VERSION } from "@/lib/line/wording";

export type LineEntry = {
  name: string;
  players: number;
  mobile: string;
  texts: { agreed: boolean; how: "box" | "notice" | null; wordingVersion: string | null; at: string };
};

export type JoinResult = { ok: true; entry: LineEntry } | { ok: false; errors: FieldErrors } | { ok: false; needsWaiver: true };

/** Checks a join and builds the line entry. Nothing is saved and nothing is texted yet. */
export async function joinLine(input: JoinInput): Promise<JoinResult> {
  // No waiver, no line, whatever the browser says.
  if (!hasWaiver(String(input?.waiverId ?? ""))) return { ok: false, needsWaiver: true };
  const clean: JoinInput = {
    waiverId: String(input.waiverId),
    firstName: String(input?.firstName ?? ""),
    lastInitial: String(input?.lastInitial ?? ""),
    players: Number(input?.players),
    mobile: String(input?.mobile ?? ""),
    // Anything other than the two ways to say yes counts as no.
    consent: input?.consent === "box" || input?.consent === "notice" ? input.consent : null,
  };
  const errors = checkJoin(clean);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    entry: {
      name: `${clean.firstName.trim()} ${clean.lastInitial.trim().toUpperCase()}.`,
      players: clean.players,
      mobile: normalizePhone(clean.mobile)!,
      texts: {
        agreed: clean.consent !== null,
        how: clean.consent,
        wordingVersion: clean.consent ? CONSENT_VERSION : null,
        at: new Date().toISOString(),
      },
    },
  };
}
