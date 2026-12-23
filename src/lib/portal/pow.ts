import "server-only";
import { createHash, randomInt } from "node:crypto";
import { hmac, randomToken, safeEqual } from "./crypto";
import { db } from "./db";

// A small proof-of-work check, built in (same idea as ALTCHA): the browser must find
// the number n where sha256(salt + n) equals the challenge. People never see it.
const MAX_NUMBER = 150_000;
const TTL_MS = 20 * 60 * 1000;

export type Challenge = { salt: string; challenge: string; max: number; expires: number; sig: string; issued: number };

export function createChallenge(): Challenge {
  const issued = Date.now();
  const expires = issued + TTL_MS;
  const salt = randomToken(12);
  const n = randomInt(0, MAX_NUMBER);
  const challenge = createHash("sha256").update(salt + n).digest("hex");
  const sig = hmac(`${salt}|${challenge}|${expires}|${issued}`);
  return { salt, challenge, max: MAX_NUMBER, expires, sig, issued };
}

/** Checks the solution and the minimum fill time. Each challenge works once. */
export async function verifyChallenge(raw: string, minSeconds = 4): Promise<boolean> {
  const s = await db();
  let p: Challenge & { number: number };
  try {
    p = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!p || typeof p.salt !== "string" || typeof p.sig !== "string") return false;
  const expected = hmac(`${p.salt}|${p.challenge}|${p.expires}|${p.issued}`);
  if (!safeEqual(expected, p.sig)) return false;
  if (Date.now() > p.expires) return false;
  if (Date.now() - p.issued < minSeconds * 1000) return false;
  const h = createHash("sha256").update(p.salt + p.number).digest("hex");
  if (h !== p.challenge) return false;
  await s`delete from portal_pow_used where expires_at < now()`;
  const rows = await s`insert into portal_pow_used (sig, expires_at) values (${p.sig}, ${new Date(p.expires)}) on conflict do nothing returning sig`;
  return rows.length === 1;
}
