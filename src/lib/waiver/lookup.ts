import { normalizePhone } from "@/lib/line/phone";
import type { SignedCopy } from "./waiver";
import { VERSIONS_ON_RECORD } from "./wording";

/** Everything on a mobile number, as "Sam P." names. No last names, birth dates, or contact details. */
export type OnRecord = { waiverId: string; copies: SignedCopy[] };

/** Written out on purpose: these were signed on version 1, so a later wording change must not relabel them. */
const signed = { signedAt: "2026-12-24T06:50:00Z", version: "2027 Shortest Version 1, Dec 23, 2026" };

/** Made-up waivers. One number can hold several, like a parent's waiver plus a teenager's or a grandparent's. */
const SAMPLE_WAIVERS: (SignedCopy & { mobile: string })[] = [
  { id: "sam-1", mobile: "(602) 555-0123", signer: "Sam P.", signerPlays: true, kids: [], ...signed },
  { id: "dana-1", mobile: "(602) 555-0145", signer: "Dana L.", signerPlays: true, kids: ["Eli L.", "Mia L."], ...signed },
  { id: "pat-1", mobile: "(602) 555-0145", signer: "Pat L.", signerPlays: true, kids: [], ...signed },
  { id: "jordan-1", mobile: "(602) 555-0164", signer: "Jordan T.", signerPlays: false, kids: ["Ava T.", "Ben T."], ...signed },
];

/**
 * Finds every waiver on a mobile number, on any wording that still counts.
 * The real version has to text a one-time code and confirm it before calling this,
 * so nobody can type in someone else's number and see, or sign again for, who's on it.
 */
export function findWaivers(mobile: string): OnRecord | null {
  const number = normalizePhone(mobile);
  if (!number) return null;
  const copies = SAMPLE_WAIVERS.filter((w) => normalizePhone(w.mobile) === number && VERSIONS_ON_RECORD.includes(w.version)).map(
    ({ id, signer, signerPlays, kids, signedAt, version }) => ({ id, signer, signerPlays, kids, signedAt, version }),
  );
  return copies.length > 0 ? { waiverId: number, copies } : null;
}
