/** What a phone needs to know about when an event's queue is open. */
export type Opening = { phase: "before" | "open" | "over"; /** "Friday, January 15" */ firstDay: string };

/** "Friday, January 15" from the database's 2027-01-15. */
export const sayDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });

/** Why nobody can join right now, or nothing when they can. */
export const whyClosed = ({ phase, firstDay }: Opening, name: string) => (phase === "before" ? `The queue opens ${firstDay}.` : phase === "over" ? `${name} is over.` : "");

/** 1st, 2nd, 3rd, 34th, 111th. */
const ENDS = { one: "st", two: "nd", few: "rd", other: "th" } as Record<Intl.LDMLPluralRule, string>;
export const nth = (n: number) => `${n}${ENDS[new Intl.PluralRules("en-US", { type: "ordinal" }).select(n)]}`;
