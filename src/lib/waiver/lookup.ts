import { normalizePhone } from "@/lib/line/phone";
import type { SignedCopy } from "./waiver";
import { WAIVER_VERSION } from "./wording";

/** Everything on a mobile number, as "Sam P." names. No last names, birth dates, or contact details. */
export type OnRecord = { waiverId: string; copies: SignedCopy[] };

const signed = { signedAt: "2026-12-24T06:50:00Z", version: WAIVER_VERSION };

/** Made-up waivers. One number can hold several, like a parent's waiver plus a teenager's or a grandparent's. */
const SAMPLE_WAIVERS: (SignedCopy & { mobile: string })[] = [
  { id: "sam-1", mobile: "(602) 555-0123", signer: "Sam P.", signerPlays: true, kids: [], ...signed },
  { id: "dana-1", mobile: "(602) 555-0145", signer: "Dana L.", signerPlays: true, kids: ["Eli L.", "Mia L."], ...signed },
  { id: "pat-1", mobile: "(602) 555-0145", signer: "Pat L.", signerPlays: true, kids: [], ...signed },
  { id: "jordan-1", mobile: "(602) 555-0164", signer: "Jordan T.", signerPlays: false, kids: ["Ava T.", "Ben T."], ...signed },
];

/**
 * Finds every waiver on a mobile number, on the current wording.
 * The real version has to text a one-time code and confirm it before calling this,
 * so nobody can type in someone else's number and see, or sign again for, who's on it.
 */
export function findWaivers(mobile: string): OnRecord | null {
  const number = normalizePhone(mobile);
  if (!number) return null;
  const copies = SAMPLE_WAIVERS.filter((w) => normalizePhone(w.mobile) === number && w.version === WAIVER_VERSION).map(
    ({ id, signer, signerPlays, kids, signedAt, version }) => ({ id, signer, signerPlays, kids, signedAt, version }),
  );
  return copies.length > 0 ? { waiverId: number, copies } : null;
}
