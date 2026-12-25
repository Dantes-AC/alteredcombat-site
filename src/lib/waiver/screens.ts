import { agesLine, type Kind } from "@/lib/line/activations";
import { ageOn, covered, shortName, type Adult, type Kid, type Mode } from "./waiver";
import { versionLine } from "./wording";

/**
 * The words on the signing screens. The screens show them from here, and a signed copy is written from here too,
 * so the copy reads the same, in the same order. The one thing left off the copy is a handle or nickname: the waiver is for the legal name. The waiver itself and its two boxes are in wording.ts.
 */
export const SAY = {
  step: (n: number, of: number) => `Waiver, step ${n} of ${of}`,
  noExceptions: "No exceptions.",
  who: "Who's playing?",
  whoHelp: "Tap one. This decides who your waiver covers.",
  blocks: [
    { mode: "self", title: "Just me", text: "I'm 18 or older, signing for myself." },
    { mode: "both", title: "Me and my kids", text: "We're all playing." },
    { mode: "kids", title: "Just my kids", text: "I'm not playing." },
  ] satisfies { mode: Mode; title: string; text: string }[],
  people: { self: "Just you", both: "You and your kids", kids: "Just your kids" } satisfies Record<Mode, string>,
  you: "You",
  youNotPlaying: "You, the parent or guardian (not playing)",
  first: "Legal first name",
  last: "Legal last name",
  handle: "Handle or nickname (optional)",
  mobile: "Mobile number",
  email: "Email, for your copy",
  dob: "Birth date",
  everyKid: "Every kid who's playing",
  notListed: "A kid who isn't listed here isn't covered.",
  kid: (n: number) => `Kid ${n}`,
  agree: "Read and agree",
  optional: "Optional",
  offers: "I would like to receive updates on offers, promotions, and events from Altered Combat.",
  check: "Check who's covered",
  covers: (n: number) => `This waiver covers ${n} ${n === 1 ? "player" : "players"}:`,
  noKids: "No kids are covered by this waiver.",
  noKidsHelp: "If your kids are playing, add them now. Signing for yourself doesn't cover them.",
  onlyMe: "I understand this waiver covers only me and no children.",
  notYou: (name: string) => `Not covered: ${name} (you).`,
  notYouHelp: "You picked just your kids. If you're playing too, add yourself.",
  // Signing a new copy with people already on record.
  missing: "Who's missing?",
  youAre: (name: string) => `You're ${name}`,
  already: "Already on your waiver",
  grown: (name: string) => `${name} is 18 now, so they sign their own waiver.`,
  newKid: (n: number, of: number) => (of > 1 ? `New kid ${n}` : "New kid"),
  otherAdult: "Another adult? They need their own waiver.",
  checkCount: (n: number) => `Check who's covered. ${n} ${n === 1 ? "player" : "players"}:`,
};

/** One line of what the signer saw, with what they typed or checked. "waiver", "agree", and "guardian" stand for the words saved with that version. */
export type Line =
  | { k: "step" | "title" | "head" | "text"; text: string }
  | { k: "notice"; title: string; text: string }
  | { k: "pick"; on: boolean; title: string; text: string }
  | { k: "box"; on: boolean; text: string }
  | { k: "field"; label: string; value: string; private?: "dob" | "mobile" | "email" }
  | { k: "person"; name: string; note?: string }
  /** The small line under the waiver. */
  | { k: "version"; text: string }
  | { k: "waiver" | "agree" | "guardian" };

/** A copy signed before a label changed keeps the old one, so the two halves of a name are told apart by how they end. */
export const isFirst = (label: string) => /first name$/i.test(label);
export const isLast = (label: string) => /last name$/i.test(label);

type Named = { first: string; last: string };
/** Birth dates here are the way they're typed, 04/09/2015. */
type KidOn = Named & { dob: string };

/** The age line for what the event has. Nothing when everything there is for all ages. */
const notice = (here: Kind[]): Line[] => { const ages = agesLine(here); return ages ? [{ k: "notice", title: ages, text: SAY.noExceptions }] : []; };
const full = (p: Named) => `${p.first.trim()} ${p.last.trim()}`;
const nameFields = (p: Named): Line[] => [{ k: "field", label: SAY.first, value: p.first.trim() }, { k: "field", label: SAY.last, value: p.last.trim() }];
const contactFields = (p: { mobile: string; email: string }): Line[] =>
  [{ k: "field", label: SAY.mobile, value: p.mobile, private: "mobile" }, { k: "field", label: SAY.email, value: p.email.trim(), private: "email" }];
const kidFields = (title: string, kid: KidOn): Line[] => [{ k: "head", text: title }, ...nameFields(kid), { k: "field", label: SAY.dob, value: kid.dob, private: "dob" }];

/** The screens for a waiver filled out from scratch, with the answers on them. */
export function newWaiverScreens({ version, mode, own = false, adult, kids, offers, onlyMe, here, day }: {
  version: string; mode: Mode; /** Someone who turned 18 starts at their own details, without the first screen. */ own?: boolean;
  adult: Adult; kids: KidOn[]; offers: boolean; onlyMe: boolean; /** What the event has to play. */ here: Kind[]; /** The day it was signed, for ages. */ day: [number, number, number];
}): Line[] {
  const steps = own ? 3 : 4;
  let step = 1;
  const next = (title: string): Line[] => [{ k: "step", text: SAY.step(step++, steps) }, { k: "title", text: title }];
  const people = covered(mode, adult, kids as Kid[], day);
  return [
    ...(own ? [] : [
      ...next(SAY.who), { k: "text", text: SAY.whoHelp },
      ...SAY.blocks.map((b) => ({ k: "pick", on: b.mode === mode, title: b.title, text: b.text })), ...notice(here),
    ] as Line[]),
    ...next(SAY.people[mode]),
    { k: "head", text: mode === "kids" ? SAY.youNotPlaying : SAY.you }, ...nameFields(adult), ...contactFields(adult),
    ...(mode === "self" ? [] : [
      { k: "head", text: SAY.everyKid }, { k: "text", text: SAY.notListed }, ...notice(here), ...kids.flatMap((k, i) => kidFields(SAY.kid(i + 1), k)),
    ] as Line[]),
    ...next(SAY.agree), { k: "waiver" }, { k: "version", text: versionLine(version) }, { k: "agree" }, ...(mode === "self" ? [] : [{ k: "guardian" }] as Line[]),
    { k: "head", text: SAY.optional }, { k: "box", on: offers, text: SAY.offers },
    ...next(SAY.check), { k: "head", text: SAY.covers(people.length) }, ...people.map((p): Line => ({ k: "person", name: full(p), note: p.note })),
    ...(mode === "self" ? [{ k: "head", text: SAY.noKids }, { k: "text", text: SAY.noKidsHelp }, { k: "box", on: onlyMe, text: SAY.onlyMe }] as Line[] : []),
    ...(mode === "kids" ? [{ k: "head", text: SAY.notYou(full(adult)) }, { k: "text", text: SAY.notYouHelp }] as Line[] : []),
  ];
}

/**
 * The screens for a new copy signed by someone already on record. Those screens show names like "Dana L." and nothing else,
 * so the full names, birth dates, and contact details that were already on record follow at the end, under a heading that says so.
 */
export function newCopyScreens({ version, updated, signer, played, playing, still, grown, added, here, day }: {
  version: string; updated: boolean; signer: Adult; played: boolean; playing: boolean; still: KidOn[]; grown: Named[]; added: KidOn[]; here: Kind[]; day: [number, number, number];
}): Line[] {
  const me = shortName(signer);
  const total = still.length + added.length + (playing ? 1 : 0);
  const changed = !updated || added.length > 0 || playing !== played;
  return [
    ...(changed ? [
      { k: "title", text: updated ? SAY.who : SAY.missing }, { k: "text", text: SAY.youAre(me) }, { k: "head", text: SAY.already },
      ...(played ? [{ k: "person", name: me, note: "you" }] : []), ...still.map((k) => ({ k: "person", name: shortName(k) })),
      ...grown.map((g) => ({ k: "text", text: SAY.grown(shortName(g)) })),
      ...(!played && playing ? [{ k: "person", name: me, note: "you, now playing" }] : []),
      ...(added.length > 0 ? notice(here) : []), ...added.flatMap((k, i) => kidFields(SAY.newKid(i + 1, added.length), k)),
      { k: "text", text: SAY.otherAdult },
    ] as Line[] : []),
    { k: "title", text: SAY.agree }, ...(updated ? [{ k: "text", text: SAY.youAre(me) }] as Line[] : []),
    { k: "waiver" }, { k: "version", text: versionLine(version) }, { k: "agree" }, ...(still.length + added.length > 0 ? [{ k: "guardian" }] as Line[] : []),
    { k: "head", text: SAY.checkCount(total) },
    ...(playing ? [{ k: "person", name: me, note: played ? "you" : "you, new" }] as Line[] : []),
    ...still.map((k): Line => ({ k: "person", name: shortName(k) })),
    ...added.map((k): Line => ({ k: "person", name: full(k), note: `age ${ageOn(k.dob, day)}, new` })),
    ...(playing ? [] : [{ k: "person", name: `Not covered: ${me}`, note: "you" }] as Line[]),
    ...grown.map((g): Line => ({ k: "person", name: `Not on this waiver: ${shortName(g)}`, note: "18 now, signs their own" })),
    { k: "head", text: "Already on record, not typed again" }, ...nameFields(signer), ...contactFields(signer),
    ...still.flatMap((k, i) => kidFields(SAY.kid(i + 1), k)),
  ];
}
