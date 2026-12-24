import { normalizePhone } from "@/lib/line/phone";
import { SAMPLE_EVENTS } from "./sample-events";
import { ageOn, arizonaToday, type SignedCopy } from "./waiver";
import { WAIVER_SINCE, WAIVER_VERSION } from "./wording";

/** Everything on a mobile number, as "Sam P." names. No last names, birth dates, or contact details. */
export type OnRecord = { waiverId: string; copies: SignedCopy[] };

/** A saved waiver. Birth dates stay on the server: the page only hears who has turned 18. */
type SavedWaiver = Omit<SignedCopy, "kids" | "turned18"> & { mobile: string; kids: { name: string; dob: string }[] };

const newest = { signedAt: WAIVER_SINCE, version: WAIVER_VERSION };
/** Written out on purpose, so these stay on an older version whatever the wording does next. */
const older = { signedAt: "2026-12-24T06:50:00Z", version: "2027 Shortest Version 1, Dec 23, 2026" };

/** Made-up waivers. One number can hold several, like a parent's waiver plus a teenager's or a grandparent's. */
const SAMPLE_WAIVERS: SavedWaiver[] = [
  { id: "sam-1", mobile: "(602) 555-0123", signer: "Sam P.", signerPlays: true, kids: [], ...newest },
  { id: "dana-1", mobile: "(602) 555-0145", signer: "Dana L.", signerPlays: true, kids: [{ name: "Eli L.", dob: "04/09/2015" }, { name: "Mia L.", dob: "10/02/2017" }], ...newest },
  { id: "pat-1", mobile: "(602) 555-0145", signer: "Pat L.", signerPlays: true, kids: [], ...newest },
  { id: "jordan-1", mobile: "(602) 555-0164", signer: "Jordan T.", signerPlays: false, kids: [{ name: "Ava T.", dob: "02/20/2014" }, { name: "Ben T.", dob: "07/11/2016" }], ...newest },
  { id: "taylor-1", mobile: "(602) 555-0178", signer: "Taylor R.", signerPlays: true, kids: [{ name: "Finn R.", dob: "05/30/2015" }], ...older },
  { id: "robin-1", mobile: "(602) 555-0192", signer: "Robin M.", signerPlays: true, kids: [{ name: "Drew M.", dob: "12/24/2008" }, { name: "Max M.", dob: "08/19/2014" }], ...newest },
  { id: "lee-1", mobile: "(602) 555-0136", signer: "Lee M.", signerPlays: true, kids: [{ name: "Kai M.", dob: "12/24/2008" }, { name: "Ivy M.", dob: "03/03/2016" }], ...older },
  { id: "casey-1", mobile: "(602) 555-0151", signer: "Casey W.", signerPlays: true, kids: [{ name: "Noa W.", dob: "09/14/2015" }], ...newest, event: SAMPLE_EVENTS[0] },
];

/**
 * Finds every waiver on a mobile number, older versions included, so the page can ask for a new signature.
 * Anyone signed for as a kid who is 18 by today in Arizona is flagged, and stops counting as covered.
 * The real version has to text a one-time code and confirm it before calling this,
 * so nobody can type in someone else's number and see, or sign again for, who's on it.
 */
export function findWaivers(mobile: string, today = arizonaToday()): OnRecord | null {
  const number = normalizePhone(mobile);
  if (!number) return null;
  const copies = SAMPLE_WAIVERS.filter((w) => normalizePhone(w.mobile) === number).map(
    ({ id, signer, signerPlays, kids, signedAt, version, event }): SignedCopy => ({
      id, signer, signerPlays, signedAt, version, event,
      kids: kids.map((k) => k.name),
      turned18: kids.filter((k) => (ageOn(k.dob, today) ?? 0) >= 18).map((k) => k.name),
    }),
  );
  return copies.length > 0 ? { waiverId: number, copies } : null;
}
