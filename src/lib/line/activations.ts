/** What people can play at an event. Each one has its own queue. An age of 0 means there's no minimum. teams is whether games split into red and blue, unless an event says otherwise. */
export const ACTIVATIONS = [
  { kind: "laser", name: "Laser Tag", minAge: 8, teams: true },
  { kind: "vr", name: "VR", minAge: 12, teams: false },
  { kind: "nerf", name: "Nerf", minAge: 0, teams: true },
] as const;
export type Kind = (typeof ACTIVATIONS)[number]["kind"];
/** One queue at an event. players is how many are in a game, which depends on what was booked. */
export type Activation = { kind: Kind; players: number; /** Whether its games split into a red team and a blue team. */ teams: boolean };

export const activation = (kind: Kind) => ACTIVATIONS.find((a) => a.kind === kind)!;

/** Which queue a link or a phone asked for. With only one at the event, it's that one. */
export function pickQueue(list: Activation[], asked: unknown): Activation | undefined {
  return list.length === 1 ? list[0] : list.find((a) => a.kind === asked);
}

/** "Ages 12 and up", or "All ages". */
export const agesFor = (kind: Kind) => (activation(kind).minAge > 0 ? `Ages ${activation(kind).minAge} and up` : "All ages");

/** How it reads in the middle of a sentence. */
const said = (kind: Kind) => (kind === "laser" ? "laser tag" : activation(kind).name);
const and = (names: string[]) => new Intl.ListFormat("en-US").format(names);

/** The age line on the waiver screens, for what this event has. Null when everything there is for all ages. */
export function agesLine(kinds: Kind[]): string | null {
  const [some, none] = [kinds.filter((k) => activation(k).minAge > 0), kinds.filter((k) => activation(k).minAge === 0)];
  if (some.length === 0) return null;
  if (kinds.length === 1) return `Minimum age for ${said(kinds[0])}: ${activation(kinds[0]).minAge} years old`;
  return `Minimum ages: ${some.map((k) => `${activation(k).name} ${activation(k).minAge}`).join(", ")}.${none.length > 0 ? ` ${and(none.map((k) => activation(k).name))} ${none.length > 1 ? "have" : "has"} no minimum age.` : ""}`;
}

/** Why a kid this age can't be on a waiver here. Old enough for one thing is enough. */
export function tooYoungHere(name: string, age: number, kinds: Kind[]): string | null {
  const least = Math.min(...kinds.map((k) => activation(k).minAge));
  if (age >= least) return null;
  return `${name} is ${age}. The minimum age ${kinds.length === 1 ? `for ${said(kinds[0])}` : "to play anything here"} is ${least}, so they can't play or be on this waiver. Take them off to continue.`;
}

/** Why some people can't be in one activation's queue. Names are the short ones, like "Mia L.". */
export const tooYoungFor = (names: string[], kind: Kind) => `${and(names)} ${names.length > 1 ? "are" : "is"} too young for ${said(kind)}. The minimum age is ${activation(kind).minAge}.`;

/** "the queue" when there's only one, "the VR queue" when there are more. */
export const theQueue = (kind: Kind, several: boolean) => (several ? `the ${activation(kind).name} queue` : "the queue");

/** The top line when a game is up next. It says which game when there's more than one kind. */
export const youreNext = (kind: Kind, several: boolean) => (several ? `You're next for ${said(kind)}.` : "You're next.");

/** Why someone can't join: they're in a queue already, or they're too young for some of them. By player id. */
export type Limits = Record<string, { inQueue?: Kind; tooYoung: Kind[] }>;

export const canPlay = (limits: Limits, id: string, kind: Kind) => !limits[id]?.inQueue && !limits[id]?.tooYoung.includes(kind);

/** Why this player can't be picked, or nothing when they can. */
export function whyNot(limits: Limits, id: string, kind: Kind, several: boolean): string {
  const has = limits[id];
  if (has?.inQueue) return `Already in ${theQueue(has.inQueue, several)}.`;
  return has?.tooYoung.includes(kind) ? `Too young for ${said(kind)}. The minimum age is ${activation(kind).minAge}.` : "";
}
