import { WAIVER_TEXT } from "./wording";

/**
 * An event that has its own names in the waiver's release. An event without any uses the standard waiver, word for word.
 * The names are only ever filled in here. Nobody edits a waiver by hand.
 */
export type WaiverEvent = { id: string; name: string; releases: string[] };

type Block = (typeof WAIVER_TEXT)[number];

/** An event's names go in right after "volunteers, ", and the general release after it stays as it is. */
const BEFORE_NAMES = "I release Altered Combat LLC, its owners, employees, contractors, and volunteers, ";

/** The waiver as shown for this event. Two things differ from the standard one: the title, and the names in the release. */
export function waiverText(event: WaiverEvent | null): Block[] {
  if (!event) return WAIVER_TEXT;
  const { name, releases } = tidy(event);
  const at = WAIVER_TEXT.findIndex((b) => b.text.startsWith(BEFORE_NAMES));
  // Showing the standard wording for a named event would leave its organizer out without anyone noticing.
  if (at < 0) throw new Error("The release sentence has changed, so event names can't be filled in.");
  const filled = BEFORE_NAMES + releases.map((n) => `${n}, `).join("") + WAIVER_TEXT[at].text.slice(BEFORE_NAMES.length);
  return [
    { kind: "h2", text: `Participant Waiver: ${name}` },
    ...WAIVER_TEXT.slice(0, at),
    { ...WAIVER_TEXT[at], text: filled },
    ...WAIVER_TEXT.slice(at + 1),
  ];
}

/** One line per name, however it was pasted. Stars go, because ** means bold in the waiver. */
export function tidy(event: WaiverEvent): WaiverEvent {
  const line = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim();
  const name = line(event.name);
  const releases = event.releases.map((r) => line(r).replace(/,$/, "")).filter(Boolean);
  if (!name || releases.length === 0) throw new Error("An event with its own waiver needs a name and at least one name in the release.");
  return { id: event.id, name, releases };
}

/** The same event with the same names. If a name is added later, people who signed without it are asked again. */
export function sameEvent(a: WaiverEvent | null | undefined, b: WaiverEvent | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.id === b.id && a.name === b.name && a.releases.join("\n") === b.releases.join("\n");
}
