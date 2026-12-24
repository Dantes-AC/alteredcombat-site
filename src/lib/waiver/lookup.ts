import { normalizePhone } from "@/lib/line/phone";
import { WAIVER_VERSION } from "./wording";

/** Who a mobile number's waivers cover, as "Sam P." and nothing more. */
export type OnRecord = { waiverId: string; names: string[] };

/** Made-up waivers. One number can hold several, like a parent's waiver plus a teenager's or a grandparent's. */
const SAMPLE_WAIVERS = [
  { mobile: "(602) 555-0123", version: WAIVER_VERSION, names: ["Sam P."] },
  { mobile: "(602) 555-0145", version: WAIVER_VERSION, names: ["Dana L.", "Eli L.", "Mia L."] },
  { mobile: "(602) 555-0145", version: WAIVER_VERSION, names: ["Pat L."] },
];

/**
 * Finds every waiver on a mobile number, on the current wording, and puts them together as one group.
 * The real version has to text a one-time code and confirm it before calling this,
 * so nobody can type in someone else's number and see who's on it.
 */
export function findWaivers(mobile: string): OnRecord | null {
  const number = normalizePhone(mobile);
  if (!number) return null;
  const names = SAMPLE_WAIVERS.filter((w) => normalizePhone(w.mobile) === number && w.version === WAIVER_VERSION).flatMap((w) => w.names);
  return names.length > 0 ? { waiverId: number, names } : null;
}
