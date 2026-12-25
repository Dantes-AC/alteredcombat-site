import { normalizePhone } from "@/lib/line/phone";
import { checkHandle, tidyHandle } from "./handle";
import { WAIVER_VERSION } from "./wording";

/** Who the waiver covers: just the adult, the adult and their kids, or just their kids. */
export type Mode = "self" | "both" | "kids";
/** first and last are the legal name. handle is what they go by, if they gave one. It shows in the queue and on the board, never on the waiver. */
export type Adult = { first: string; last: string; handle?: string; mobile: string; email: string };
export type Kid = { id: number; first: string; last: string; handle?: string; dob: string };
export type Covered = { first: string; last: string; note: string };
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

export function covered(mode: Mode, adult: Adult, kids: Kid[], day = arizonaToday()): Covered[] {
  const out: Covered[] = [];
  if (mode !== "kids") out.push({ first: adult.first.trim(), last: adult.last.trim(), note: "adult" });
  if (mode !== "self") for (const k of kids) out.push({ first: k.first.trim(), last: k.last.trim(), note: `age ${ageOn(k.dob, day)}` });
  return out;
}

/** "Sam P." the way a legal name shows everywhere outside the waiver itself. */
export function shortName(p: { first: string; last: string }): string {
  return `${p.first.trim()} ${p.last.trim().charAt(0).toUpperCase()}.`;
}

/** Problems with the people on the waiver, keyed by the id of the box to fix. Empty means it's good. */
export function checkPeople(mode: Mode, adult: Adult, kids: Kid[]): Errors {
  const e: Errors = {};
  if (!adult.first.trim()) e["adult-first"] = "Enter your legal first name.";
  if (!adult.last.trim()) e["adult-last"] = "Enter your legal last name.";
  const handle = mode !== "kids" && checkHandle(adult.handle);
  if (handle) e["adult-handle"] = handle;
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
    if (!k.first.trim()) e[`kid-${k.id}-first`] = "Enter your kid's legal first name.";
    if (!k.last.trim()) e[`kid-${k.id}-last`] = "Enter your kid's legal last name.";
    if (k.first.trim() && k.last.trim() && alreadyOn.some((n) => n.toLowerCase() === shortName(k).toLowerCase()))
      e[`kid-${k.id}-first`] = `${shortName(k)} is already on this waiver.`;
    const handle = checkHandle(k.handle);
    if (handle) e[`kid-${k.id}-handle`] = handle;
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
  /** What people on it go by, by their place on the copy: 0 is the signer, 1 is the first kid. Kept beside the signed copy, not on it. */
  handles?: Record<number, string>;
  /** Kids on this copy who are 18 now. They stay on it as proof, but it no longer covers them. */
  turned18?: string[];
  signedAt: string;
  version: string;
  offers?: boolean;
  replacedBy?: string;
  /** The event it was signed at. */
  event?: string;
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

/** The copies that count: not replaced, and on the newest wording. */
export function inUse(copies: SignedCopy[]): SignedCopy[] {
  return copies.filter((c) => !c.replacedBy && c.version === WAIVER_VERSION);
}

/** One person on a waiver. The id says which copy, then their place on it: 0 is the signer, 1 is the first kid. */
export type Player = { id: string; /** "Sam P." */ name: string; handle?: string };

/** What the queue and the board call them. */
export const calledBy = (p: Player) => p.handle || p.name;

/** Everyone the copies in use cover, newest first. A kid on two parents' waivers counts once. A parent and a kid with the same name are two people. */
export function rosterOn(copies: SignedCopy[]): Player[] {
  const seen = new Set<string>();
  return inUse(copies).reverse().flatMap((c) => {
    const on = [
      ...(c.signerPlays ? [{ id: `${c.id}.0`, name: c.signer, handle: c.handles?.[0], key: `adult ${c.signer}` }] : []),
      ...c.kids.map((name, i) => ({ id: `${c.id}.${i + 1}`, name, handle: c.handles?.[i + 1], key: `kid ${name}` })).filter((k) => !c.turned18?.includes(k.name)),
    ].filter((p) => !seen.has(p.key));
    for (const p of on) seen.add(p.key);
    return on.map(({ id, name, handle }) => ({ id, name, handle }));
  });
}

/** The same copies, with what people just typed for what they go by. An empty one takes it off. */
export function withHandles(copies: SignedCopy[], typed: Record<string, string>): SignedCopy[] {
  return copies.map((c) => {
    const handles = { ...c.handles };
    for (const [id, handle] of Object.entries(typed)) if (id.startsWith(`${c.id}.`)) handles[Number(id.split(".")[1])] = tidyHandle(handle);
    return { ...c, handles };
  });
}

/** Their names. */
export function everyoneOn(copies: SignedCopy[]): string[] {
  return rosterOn(copies).map((p) => p.name);
}

/** Copies on an older wording that still cover someone nobody has signed the newest one for. */
export function needNewSignature(copies: SignedCopy[]): SignedCopy[] {
  const covered = everyoneOn(copies);
  return copies.filter((c) => !c.replacedBy && c.version !== WAIVER_VERSION && playersOn(c).some((n) => !covered.includes(n)));
}

/** Players signed for as kids who are 18 now and haven't signed their own yet. Replaced copies count too, so signing again never drops the flag. */
export function needOwnWaiver(copies: SignedCopy[]): string[] {
  const covered = everyoneOn(copies);
  return [...new Set(copies.flatMap((c) => c.turned18 ?? []))].filter((n) => !covered.includes(n));
}
