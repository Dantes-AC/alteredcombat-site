import "server-only";
import { createHash } from "node:crypto";
import { AGREE_TEXT, GUARDIAN_TEXT, WAIVER_TEXT, WAIVER_VERSION } from "../wording";
import type { Sql } from "./db";

export type Wording = { version: string; body: { kind: "h2" | "h3" | "p"; text: string }[]; agree: string; guardian: string };

/** Keeps the exact words a waiver was signed on, once per version, and returns their fingerprint. */
export async function saveWording(s: Sql, { version, body }: Pick<Wording, "version" | "body"> = { version: WAIVER_VERSION, body: WAIVER_TEXT }): Promise<string> {
  const sha = createHash("sha256").update(JSON.stringify([version, body, AGREE_TEXT, GUARDIAN_TEXT])).digest("hex");
  await s`insert into waivers.wordings (sha256, version, body, agree_text, guardian_text)
          values (${sha}, ${version}, ${s.json(body as never)}, ${AGREE_TEXT}, ${GUARDIAN_TEXT}) on conflict (sha256) do nothing`;
  return sha;
}
