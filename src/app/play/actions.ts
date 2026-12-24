"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { checkJoin, type FieldErrors, type JoinInput } from "@/lib/line/join";
import { normalizePhone } from "@/lib/line/phone";
import { CONSENT_VERSION } from "@/lib/line/wording";
import { copyToEvent, sendCopies } from "@/lib/waiver/store/deliver";
import { previewOnly } from "@/lib/waiver/store/guard";
import { currentEvent, emailedCopy, findByMobile, forPlayers, getWaivers, noteCheck, signAgain, signNew, type NewCopy, type NewWaiver, type Signing } from "@/lib/waiver/store/store";
import { everyoneOn, inUse, playersOn, type Errors, type SignedCopy } from "@/lib/waiver/waiver";

export type LineEntry = {
  name: string;
  players: number;
  mobile: string;
  texts: { agreed: boolean; how: "box" | "notice" | null; wordingVersion: string | null; at: string };
};

export type JoinResult = { ok: true; entry: LineEntry } | { ok: false; errors: FieldErrors } | { ok: false; needsWaiver: true };
export type SignResult = { ok: true; copy: SignedCopy } | { ok: false; errors?: Errors; message: string };

const NO_EVENT = "There's no event to sign for right now. Scan the QR code at our booth again, or ask one of our crew.";

/**
 * Looks for waivers on a mobile number, and notes the ones that count as checked at this event.
 * Returns first names and last initials, nothing else.
 * The real version has to text a one-time code and confirm it before this answers,
 * so nobody can type in someone else's number and see, or sign again for, who's on it.
 */
export async function checkWaiver(mobile: string, eventCode: string | null): Promise<SignedCopy[]> {
  previewOnly();
  const [found, event] = await Promise.all([findByMobile(String(mobile ?? "")), currentEvent(eventCode ? String(eventCode) : null)]);
  const copies = found.map((w) => forPlayers(w));
  const good = inUse(copies).filter((c) => playersOn(c).length > 0).map((c) => c.id);
  if (event && good.length > 0) {
    await noteCheck(event, good);
    after(() => copyToEvent(good, event.id));
  }
  return copies;
}

/** Saves a waiver filled out from scratch. The page says it's done only after this says ok. */
export async function signWaiver(input: NewWaiver, eventCode: string | null): Promise<SignResult> {
  return finish(eventCode, (event, where) => signNew(input, event, where));
}

/** Saves a new copy for someone already on record: a kid added, the signer playing too, or a newer version of the waiver. */
export async function signNewCopy(input: NewCopy, eventCode: string | null): Promise<SignResult> {
  return finish(eventCode, (event, where) => signAgain(input, event, where));
}

export type EmailStatus = { status: "sending" | "sent" | "preview" | "failed"; to: string };

/** How the player's emailed copy is doing. "sent" only once the email service has taken it. Shows d•••@example.com, never the whole address. */
export async function emailStatus(id: string): Promise<EmailStatus | null> {
  previewOnly();
  const found = await emailedCopy(String(id ?? ""));
  if (!found) return null;
  const [name, domain] = [found.email.slice(0, found.email.lastIndexOf("@")), found.email.slice(found.email.lastIndexOf("@"))];
  const status = found.status === null ? "sending" : found.status === "done" ? "sent" : found.status === "held" ? "preview" : "failed";
  return { status, to: `${name.slice(0, 1)}•••${domain}` };
}

type Event = NonNullable<Awaited<ReturnType<typeof currentEvent>>>;
async function finish(eventCode: string | null, sign: (event: Event, where: { ip: string; device: string }) => Promise<Signing>): Promise<SignResult> {
  previewOnly();
  const event = await currentEvent(eventCode ? String(eventCode) : null);
  if (!event) return { ok: false, message: NO_EVENT };
  const h = await headers();
  const where = { ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64), device: (h.get("user-agent") ?? "").slice(0, 300) };
  const result = await sign(event, where);
  if (!result.ok) return "errors" in result ? { ok: false, errors: result.errors, message: "Something needs a fix first." } : result;
  after(() => sendCopies(result.id, event.id));
  const [saved] = await getWaivers([result.id]);
  return { ok: true, copy: forPlayers(saved) };
}

/** Checks a join and builds the line entry. The line itself isn't saved yet, and nothing is texted. */
export async function joinLine(input: JoinInput): Promise<JoinResult> {
  previewOnly();
  // No waiver, no line, whatever the browser says. Players on an older version don't count until they sign the new one.
  const ids = Array.isArray(input?.waiverIds) ? input.waiverIds.slice(0, 50).map(String) : [];
  const covers = everyoneOn((await getWaivers(ids)).map((w) => forPlayers(w))).length;
  if (covers === 0) return { ok: false, needsWaiver: true };
  const clean: JoinInput = {
    waiverIds: ids,
    firstName: String(input?.firstName ?? ""),
    lastInitial: String(input?.lastInitial ?? ""),
    players: Number(input?.players),
    mobile: String(input?.mobile ?? ""),
    covers,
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
