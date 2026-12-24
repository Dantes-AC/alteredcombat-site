"use server";

import { checkJoin, NEW_WAIVER_ID, type FieldErrors, type JoinInput } from "@/lib/line/join";
import { normalizePhone } from "@/lib/line/phone";
import { CONSENT_VERSION } from "@/lib/line/wording";
import { findWaivers, type OnRecord } from "@/lib/waiver/lookup";
import { findEvent } from "@/lib/waiver/sample-events";
import { everyoneOn } from "@/lib/waiver/waiver";

export type LineEntry = {
  name: string;
  players: number;
  mobile: string;
  texts: { agreed: boolean; how: "box" | "notice" | null; wordingVersion: string | null; at: string };
};

export type JoinResult = { ok: true; entry: LineEntry } | { ok: false; errors: FieldErrors } | { ok: false; needsWaiver: true };

/** Looks for a waiver by mobile number, in made-up data only. Returns first names and last initials, nothing else. */
export async function checkWaiver(mobile: string): Promise<OnRecord | null> {
  return findWaivers(String(mobile ?? ""));
}

/** Checks a join and builds the line entry. Nothing is saved and nothing is texted yet. */
export async function joinLine(input: JoinInput): Promise<JoinResult> {
  // No waiver, no line, whatever the browser says.
  const waiverId = String(input?.waiverId ?? "");
  const onRecord = findWaivers(waiverId);
  const eventId = input?.eventId == null ? null : String(input.eventId);
  const found = findEvent(eventId);
  if (!found.ok) return { ok: false, needsWaiver: true };
  // Players on an older version of the waiver, or without this event's names, don't count until they sign the one for here.
  const covers = onRecord ? everyoneOn(onRecord.copies, found.event).length : 0;
  if (covers === 0 && waiverId !== NEW_WAIVER_ID) return { ok: false, needsWaiver: true };
  const clean: JoinInput = {
    waiverId,
    eventId,
    firstName: String(input?.firstName ?? ""),
    lastInitial: String(input?.lastInitial ?? ""),
    players: Number(input?.players),
    mobile: String(input?.mobile ?? ""),
    // A waiver on record sets its own count. One filled out on the preview isn't saved, so its count comes from the page.
    covers: onRecord ? covers : Number(input?.covers) || 0,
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
