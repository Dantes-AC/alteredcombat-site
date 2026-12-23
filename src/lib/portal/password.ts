import "server-only";
import { hash, verify } from "@node-rs/argon2";

// OWASP Password Storage Cheat Sheet: Argon2id, 19 MiB memory, 2 iterations, 1 lane.
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const MIN_LENGTH = 15;
export const MIN_LENGTH_WITH_TWO_STEP = 8;
export const MAX_LENGTH = 128;

const COMMON = new Set(
  [
    "password", "password1", "password123", "123456789012345", "qwertyuiopasdfg", "iloveyou",
    "letmein", "welcome", "admin", "changeme", "lasertag", "alteredcombat", "passwordpassword",
    "123456789", "1234567890", "12345678901", "123456789012", "1234567890123", "12345678901234",
    "qwertyuiop", "asdfghjkl", "zxcvbnm", "abc123", "football", "baseball", "monkey", "dragon",
    "sunshine", "princess", "trustno1", "superman", "batman", "starwars", "whatever", "shadow",
  ].map((s) => s.toLowerCase()),
);

export function checkPassword(pw: string, twoStepOn = false): string | null {
  const min = twoStepOn ? MIN_LENGTH_WITH_TWO_STEP : MIN_LENGTH;
  if (pw.length < min) return `Use at least ${min} characters. A short phrase works well.`;
  if (pw.length > MAX_LENGTH) return `Use ${MAX_LENGTH} characters or fewer.`;
  const lower = pw.toLowerCase();
  const squashed = lower.replace(/[^a-z0-9]/g, "");
  if (COMMON.has(lower) || COMMON.has(squashed)) return "That password is too common. Try a short phrase only you would know.";
  if (/^(.)\1+$/.test(pw)) return "That password is too easy to guess.";
  return null;
}

export function hashPassword(pw: string): Promise<string> {
  return hash(pw, OPTS);
}

export async function verifyPassword(stored: string | null, pw: string): Promise<boolean> {
  if (!stored) {
    // Spend the same time when there is no account, so timing doesn't reveal who has one.
    await hash(pw, OPTS);
    return false;
  }
  try {
    return await verify(stored, pw);
  } catch {
    return false;
  }
}
