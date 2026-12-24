import { tidy, type WaiverEvent } from "./events";

/**
 * Made-up events for the preview. This repo is public, so real organizers, venues, and cities never go in it:
 * the real version reads them from the private database, where the owner types them in.
 */
export const SAMPLE_EVENTS: WaiverEvent[] = [
  { id: "sample-con", name: "Sample Con", releases: ["Example Shows LLC d/b/a Sample Con", "the City of Exampleville", "the Exampleville Event Center"] },
  { id: "sample-fest", name: "Sample Fest", releases: ["Placeholder Festivals LLC", "Placeholder Park"] },
].map(tidy);

/** No event in the link means the standard waiver. A link to an event we don't have is an error, never the standard waiver. */
export function findEvent(id: string | null | undefined): { ok: true; event: WaiverEvent | null } | { ok: false } {
  if (id === null || id === undefined) return { ok: true, event: null };
  const event = SAMPLE_EVENTS.find((e) => e.id === id);
  return event ? { ok: true, event } : { ok: false };
}
