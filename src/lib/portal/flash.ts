import "server-only";
import { hmac, safeEqual } from "./crypto";
import { db } from "./db";

const sig = (ok: string, error: string) => hmac(`flash|${ok}|${error}`).slice(0, 16);

/**
 * Adds a short signature to an ok or error message in a page address, so the page only shows
 * messages the site wrote, never text someone put in a link.
 */
export function flashParams(msg: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(msg)) if (v !== undefined) out[k] = v;
  if (out.ok !== undefined || out.error !== undefined) out.fs = sig(out.ok ?? "", out.error ?? "");
  return out;
}

export function flashQuery(msg: Record<string, string | undefined>): string {
  return new URLSearchParams(flashParams(msg)).toString();
}

export async function flashIsOurs(ok: string | undefined, error: string | undefined, fs: string | undefined): Promise<boolean> {
  if (!fs) return false;
  await db(); // loads the signing key
  return safeEqual(fs, sig(ok ?? "", error ?? ""));
}
