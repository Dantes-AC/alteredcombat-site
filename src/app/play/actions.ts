"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { pickQueue, tooYoungFor, type Kind, type Limits } from "@/lib/line/activations";
import { checkHandles, checkJoin, type FieldErrors, type JoinInput } from "@/lib/line/join";
import { groupIn, invite, joinAlone, joinGroup, leave, limits, myPlace, myPlaces, phase, startGroup, waits, whoOn, type Place } from "@/lib/line/store";
import { normalizePhone } from "@/lib/line/phone";
import { HEADS_UPS, type Wait } from "@/lib/line/wait";
import type { Ask } from "@/lib/line/teams";
import { sayDay, whyClosed } from "@/lib/line/when";
import { CONSENT_VERSION } from "@/lib/line/wording";
import { copyToEvent, sendCopies } from "@/lib/waiver/store/deliver";
import { previewOnly } from "@/lib/waiver/store/guard";
import { changeHandles, currentEvent, emailedCopy, findByMobile, forPlayers, getWaivers, noteCheck, signAgain, signNew, type NewCopy, type NewWaiver, type SavedWaiver, type Signing } from "@/lib/waiver/store/store";
import { calledBy, inUse, playersOn, rosterOn, type Errors, type Player, type SignedCopy } from "@/lib/waiver/waiver";

export type SignResult = { ok: true; copy: SignedCopy } | { ok: false; errors?: Errors; message: string };

const NO_EVENT = "There's no event to sign for right now. Scan the QR code at the arena again, or ask one of our crew.";

/**
 * Looks for waivers on a mobile number, and notes the ones that count as checked at this event.
 * Returns first names, last initials, and what people go by, nothing else.
 * The real version has to text a one-time code and confirm it before this answers,
 * so nobody can type in someone else's number and see, or sign again for, who's on it.
 */
export async function checkWaiver(mobile: string, eventCode: string | null): Promise<{ copies: SignedCopy[]; /** Every spot they have right now. */ places: Place[] }> {
  previewOnly();
  const [found, event] = await Promise.all([findByMobile(String(mobile ?? "")), currentEvent(eventCode ? String(eventCode) : null)]);
  const copies = found.map((w) => forPlayers(w));
  const good = inUse(copies).filter((c) => playersOn(c).length > 0).map((c) => c.id);
  if (event && good.length > 0) {
    await noteCheck(event, good);
    after(() => copyToEvent(good, event.id));
  }
  return { copies, places: event ? await myPlaces(event, [...new Set(found.map((w) => w.mobile))]) : [] };
}

/** The spots this phone already joined with, so the queue link opens right on them. The phone keeps the waivers' long random ids for that, and never a name or number. */
export async function mySpots(waiverIds: string[], eventCode: string): Promise<{ copies: SignedCopy[]; places: Place[] }> {
  previewOnly();
  const [who, event] = await Promise.all([signers(waiverIds), currentEvent(String(eventCode))]);
  return { copies: who.waivers.map((w) => forPlayers(w)), places: event ? await myPlaces(event, who.signers) : [] };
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

/** The mobile numbers behind the waivers a phone just checked or signed, and everyone those waivers cover. */
async function signers(ids: unknown): Promise<{ signers: string[]; players: Player[]; waivers: SavedWaiver[] }> {
  const waivers = await getWaivers(Array.isArray(ids) ? ids.slice(0, 50).map(String) : []);
  return { signers: [...new Set(waivers.map((w) => w.mobile))], players: rosterOn(waivers.map((w) => forPlayers(w))), waivers };
}

export type JoinResult =
  | { ok: true; place: Place }
  | { ok: false; errors: FieldErrors }
  | { ok: false; needsWaiver: true }
  | { ok: false; already: Place }
  | { ok: false; message: string };
/** Alone in the line, starting a group, or joining the one behind a friend's link. */
export type JoinAs = { how: "alone" } | { how: "start" } | { how: "group"; code: string };

/** Saves a spot in one queue, or in a group that isn't in one yet. asked is which queue, and a friend's group says that itself. Nothing is texted. */
export async function joinLine(input: JoinInput, eventCode: string | null, as: JoinAs, asked: Kind): Promise<JoinResult> {
  previewOnly();
  // No waiver, no line, whatever the browser says. Players on an older version don't count until they sign the new one.
  let who = await signers(input?.waiverIds);
  if (who.players.length === 0) return { ok: false, needsWaiver: true };
  // Anything other than the two ways to say yes counts as no.
  const consent = input.consent === "box" || input.consent === "notice" ? input.consent : null;
  // What someone goes by can change here, but only for people on these waivers.
  const typed = Object.fromEntries(who.players.flatMap((p) => (typeof input.handles?.[p.id] === "string" ? [[p.id, input.handles[p.id]]] : [])));
  if (Object.keys(checkHandles(typed)).length > 0) return { ok: false, message: "One of the handles or nicknames can't go on our board. Change it, or leave it empty." };
  if (Object.keys(typed).length > 0) {
    await changeHandles(typed);
    who = await signers(input.waiverIds);
  }
  const event = await currentEvent(eventCode ? String(eventCode) : null);
  if (!event) return { ok: false, message: "There's no queue open right now. Ask one of our crew." };
  const closed = whyClosed({ phase: phase(event), firstDay: sayDay(event.starts_on) }, event.name);
  if (closed) return { ok: false, message: closed };
  const code = as?.how === "group" ? String(as.code ?? "") : "";
  const group = code ? await invite(event, code) : null;
  if (code && !group) return { ok: false, message: "That party isn't there anymore. Ask your friend for a new link, or join the queue yourself." };
  const queue = pickQueue(event.activations, group?.kind ?? asked);
  if (!queue) return { ok: false, message: "Pick what you want to play first." };
  // Names come from the waivers, never from the browser.
  const playing = who.players.filter((p) => Array.isArray(input.playing) && input.playing.includes(p.id));
  const mobile = String(input.mobile ?? "");
  const errors = checkJoin({ playing: playing.length, mobile }, queue.players);
  const can = await limits(event, who.waivers);
  const young = playing.filter((p) => can[p.id]?.tooYoung.includes(queue.kind)).map((p) => p.name);
  if (young.length > 0) errors.playing = `${tooYoungFor(young, queue.kind)} Uncheck ${young.length > 1 ? "them" : "their name"} to go on.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const sides: Ask = input.sides === "against" ? "against" : "same";
  const party = {
    sides,
    signers: who.signers, people: playing.map((p) => ({ waiver: p.id.split(".")[0], person: Number(p.id.split(".")[1]), name: calledBy(p), legal: p.handle ? p.name : null, who: whoOn(who.waivers, p.id) })),
    mobile: normalizePhone(mobile)!, texts: consent !== null, headsUp: HEADS_UPS.find((h) => h === input.headsUp), textsHow: consent, textsVersion: consent ? CONSENT_VERSION : null,
  };
  const result = code ? await joinGroup(event, party, code) : as?.how === "start" ? await startGroup(event, queue.kind, party) : await joinAlone(event, queue.kind, party);
  return !result.ok && "message" in result && result.who ? { ok: false, errors: { playing: result.message } } : result;
}

/** What the screens need to know before someone joins: each queue's wait, for 1 player, for 2, and so on, and who can't join what. */
export type Outlook = { waits: Partial<Record<Kind, Wait[]>>; limits: Limits };
export async function outlook(waiverIds: string[], eventCode: string | null): Promise<Outlook | null> {
  previewOnly();
  const [who, event] = await Promise.all([signers(waiverIds), currentEvent(eventCode ? String(eventCode) : null)]);
  if (!event) return null;
  const [can, all] = await Promise.all([limits(event, who.waivers), Promise.all(event.activations.map(async ({ kind }) => [kind, await waits(event, kind, who.players.length)] as const))]);
  return { waits: Object.fromEntries(all), limits: can };
}

/** Where one of this phone's spots is now. It asks every few seconds while they wait. */
export async function whereAmI(waiverIds: string[], eventCode: string | null, id: string): Promise<Place | null> {
  previewOnly();
  const [who, event] = await Promise.all([signers(waiverIds), currentEvent(eventCode ? String(eventCode) : null)]);
  return event ? myPlace(event, who.signers, String(id)) : null;
}

/** "We're all here". */
export async function allHere(waiverIds: string[], eventCode: string | null, id: string, sides: Ask | null): Promise<Place | null> {
  previewOnly();
  const [who, event] = await Promise.all([signers(waiverIds), currentEvent(eventCode ? String(eventCode) : null)]);
  return event ? groupIn(event, who.signers, String(id), sides === "against" ? "against" : "same") : null;
}

export async function leaveLine(waiverIds: string[], eventCode: string | null, id: string): Promise<void> {
  previewOnly();
  const [who, event] = await Promise.all([signers(waiverIds), currentEvent(eventCode ? String(eventCode) : null)]);
  if (event) await leave(event, who.signers, String(id));
}
