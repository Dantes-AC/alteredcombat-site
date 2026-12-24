import "server-only";
import { put } from "@vercel/blob";
import type { SavedWaiver } from "./store";
import { waiverPdf } from "./pdf";
import { isoDay } from "./words";

/** The waivers' own private store, connected in Vercel with a name that starts with WAIVER. The site's other store is never used for these. */
function store(): { storeId?: string; token?: string } | null {
  const find = (end: string) => Object.entries(process.env).find(([k, v]) => v && k.startsWith("WAIVER") && k.endsWith(end))?.[1];
  const storeId = find("STORE_ID");
  if (storeId) return { storeId };
  const token = find("READ_WRITE_TOKEN");
  return token ? { token } : null;
}

export const backupReady = () => store() !== null;

/** Two private files: the waiver as a PDF, and the saved record behind it, so the database could be rebuilt from these alone. */
export async function backUp(w: SavedWaiver): Promise<void> {
  const to = store();
  if (!to) throw new Error("The backup store isn't connected.");
  const name = `${isoDay(w.signed_at)}/${w.id}`;
  // replaced_by is left out because it changes later. A backup says what was true when it was signed.
  const record = JSON.stringify({ ...w, replaced_by: undefined }, null, 1);
  // Never public, and there's no fallback: if the store isn't private, this fails and shows on the owner's page.
  const options = { ...to, access: "private" as const, addRandomSuffix: false, allowOverwrite: true, abortSignal: AbortSignal.timeout(20_000) };
  await put(`waivers/${name}.pdf`, Buffer.from(await waiverPdf({ ...w, replaced_by: null }, "owner")), { ...options, contentType: "application/pdf" });
  await put(`waivers/${name}.json`, record, { ...options, contentType: "application/json" });
}
