import { normalizePhone } from "@/lib/line/phone";
import { sameEvent, type WaiverEvent } from "./events";
import { WAIVER_VERSION } from "./wording";

/** Who the waiver covers: just the adult, the adult and their kids, or just their kids. */
export type Mode = "self" | "both" | "kids";
export type Adult = { first: string; last: string; mobile: string; email: string };
export type Kid = { id: number; first: string; last: string; dob: string };
export type Covered = { first: string; last: string; note: string };
/** What an acceptance has to carry: which wording it was for, with which event's names, and when. */
export type Acceptance = { version: string; event: WaiverEvent | null; at: string; offers: boolean };
export type Errors = Record<string, string>;

/** Stand-in for today's event. */
export const EVENT = { activity: "laser tag", minAge: 8 };

/** Formats a birth date as it's typed: 06/15/2016. */
export function formatDob(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** Today in Arizona as [year, month, day], so an age never depends on the phone's time zone. */
export function arizonaToday(now = new Date()): [number, number, number] {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix" }).format(now).split("-").map(Number);
  return [y, m, d];
}

/** Age in whole years on the given day, or null when it isn't a real past date. */
export function ageOn(dob: string, [ty, tm, td] = arizonaToday()): number | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dob);
  if (!match) return null;
  const [m, d, y] = match.slice(1).map(Number);
  const real = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return null;
  const age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  return age < 0 ? null : age;
}

export function covered(mode: Mode, adult: Adult, kids: Kid[]): Covered[] {
  const out: Covered[] = [];
  if (mode !== "kids") out.push({ first: adult.first.trim(), last: adult.last.trim(), note: "adult" });
  if (mode !== "self") for (const k of kids) out.push({ first: k.first.trim(), last: k.last.trim(), note: `age ${ageOn(k.dob)}` });
  return out;
}

/** "Sam P." the way names show everywhere outside the waiver itself. */
export function shortName(p: { first: string; last: string }): string {
  return `${p.first.trim()} ${p.last.trim().charAt(0).toUpperCase()}.`;
}

/** Problems with the people on the waiver, keyed by the id of the box to fix. Empty means it's good. */
export function checkPeople(mode: Mode, adult: Adult, kids: Kid[]): Errors {
  const e: Errors = {};
  if (!adult.first.trim()) e["adult-first"] = "Enter your first name.";
  if (!adult.last.trim()) e["adult-last"] = "Enter your last name.";
  if (!adult.mobile.trim()) e["adult-mobile"] = "Enter your mobile number.";
  else if (!normalizePhone(adult.mobile)) e["adult-mobile"] = "Check the number. It needs 10 digits, starting with a real area code.";
  if (!/^\S+@\S+\.\S+$/.test(adult.email.trim())) e["adult-email"] = "Enter an email address for your copy.";
  return mode === "self" ? e : { ...e, ...checkKids(kids) };
}

/** Problems with the kids being added. alreadyOn is who the waiver has now, as "Sam P.". */
export function checkKids(kids: Kid[], alreadyOn: string[] = []): Errors {
  const e: Errors = {};
  if (kids.length === 0) e["kids"] = "Add at least one kid.";
  for (const k of kids) {
    const name = k.first.trim() || "This kid";
    if (!k.first.trim()) e[`kid-${k.id}-first`] = "Enter your kid's first name.";
    if (!k.last.trim()) e[`kid-${k.id}-last`] = "Enter your kid's last name.";
    if (k.first.trim() && k.last.trim() && alreadyOn.some((n) => n.toLowerCase() === shortName(k).toLowerCase()))
      e[`kid-${k.id}-first`] = `${shortName(k)} is already on this waiver.`;
    const age = ageOn(k.dob);
    if (age === null) e[`kid-${k.id}-dob`] = "Enter a birth date, like 06/15/2016.";
    else if (age >= 18) e[`kid-${k.id}-dob`] = `${name} is 18 or older and has to sign their own waiver. Take them off this one.`;
    else if (age < EVENT.minAge)
      e[`kid-${k.id}-dob`] = `${name} is ${age}. The minimum age for ${EVENT.activity} is ${EVENT.minAge}, so they can't play or be on this waiver. Take them off to continue.`;
  }
  return e;
}

/** Problems with the required boxes. They start unchecked every time, and any change to who is covered clears them. */
export function checkBoxes(agreed: boolean, withKids: boolean, guardian: boolean): Errors {
  const e: Errors = {};
  if (!agreed) e["agree"] = "Check the box to agree to the waiver.";
  if (withKids && !guardian) e["guardian"] = "Confirm you're the parent or legal guardian of every kid listed.";
  return e;
}

/**
 * One signed waiver, with "Sam P." names only. A signed copy never changes: adding someone means signing a new copy,
 * and replacedBy points the earlier one at it. Both stay on record, as proof of who signed for whom, and when.
 */
export type SignedCopy = {
  id: string;
  signer: string;
  signerPlays: boolean;
  kids: string[];
  /** Kids on this copy who are 18 now. They stay on it as proof, but it no longer covers them. */
  turned18?: string[];
  signedAt: string;
  version: string;
  /** The event and names it was signed with, copied as they were that day. None means the standard waiver. */
  event?: WaiverEvent | null;
  offers?: boolean;
  replacedBy?: string;
};

/** Everyone the copy was signed for, whatever has changed since. A parent who signed for just their kids isn't a player. */
export function signedFor(copy: SignedCopy): string[] {
  return copy.signerPlays ? [copy.signer, ...copy.kids] : copy.kids;
}

/** The kids a copy still covers: anyone who has turned 18 signs their own. */
export function kidsNow(copy: SignedCopy): string[] {
  return copy.kids.filter((n) => !copy.turned18?.includes(n));
}

/** The players a copy still covers. */
export function playersOn(copy: SignedCopy): string[] {
  return copy.signerPlays ? [copy.signer, ...kidsNow(copy)] : kidsNow(copy);
}

/**
 * The copies that count at this event (null is an event without its own names): not replaced, and on the newest wording.
 * An event with its own names only takes a waiver signed with those names. Anywhere else, any copy counts,
 * because an event's version holds every word of the standard release.
 */
export function inUse(copies: SignedCopy[], event: WaiverEvent | null): SignedCopy[] {
  return copies.filter((c) => !c.replacedBy && c.version === WAIVER_VERSION && (!event || sameEvent(c.event, event)));
}

/** Everyone covered by the copies in use, newest first. Someone on two people's waivers counts once. */
export function everyoneOn(copies: SignedCopy[], event: WaiverEvent | null): string[] {
  return inUse(copies, event).reduceRight<string[]>((all, c) => [...all, ...playersOn(c).filter((n) => !all.includes(n))], []);
}

/** Copies that don't count here, on an older wording or without this event's names, and still list someone who isn't covered. One per signer, their newest. */
export function needNewSignature(copies: SignedCopy[], event: WaiverEvent | null): SignedCopy[] {
  const covered = everyoneOn(copies, event);
  const counts = inUse(copies, event);
  const waiting = copies.filter((c) => !c.replacedBy && !counts.includes(c) && playersOn(c).some((n) => !covered.includes(n)));
  return newestPerSigner(waiting);
}

/** Someone can hold several copies, like a standard one and an event's. Signing starts from their newest. */
export function newestPerSigner(copies: SignedCopy[]): SignedCopy[] {
  const newest = new Map<string, SignedCopy>();
  for (const c of copies) {
    const held = newest.get(c.signer);
    if (!held || c.signedAt >= held.signedAt) newest.set(c.signer, c);
  }
  return [...newest.values()];
}

/** Players signed for as kids who are 18 now and haven't signed their own yet. Replaced copies count too, so signing again never drops the flag. */
export function needOwnWaiver(copies: SignedCopy[], event: WaiverEvent | null): string[] {
  const covered = everyoneOn(copies, event);
  return [...new Set(copies.flatMap((c) => c.turned18 ?? []))].filter((n) => !covered.includes(n));
}
