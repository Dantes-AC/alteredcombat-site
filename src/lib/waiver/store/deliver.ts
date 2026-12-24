import "server-only";
import { backupReady, backUp } from "./backup";
import { db } from "./db";
import { driveConnected, missingFromDrive, toDrive } from "./drive";
import { mailProof } from "./mail";
import { getWaivers, type SavedWaiver } from "./store";

type Result = { status: "done" | "failed" | "held" | "off"; detail: string };

async function note(id: string, kind: "email" | "backup", job: () => Promise<Result>) {
  let r: Result;
  try {
    r = await job();
  } catch (e) {
    // Record number only: names, numbers, and addresses stay out of the logs.
    console.error(`[waiver] ${kind} failed for ${id.slice(0, 8)}:`, e instanceof Error ? e.message : e);
    r = { status: "failed", detail: e instanceof Error ? e.message.slice(0, 200) : "Unknown problem." };
  }
  const s = await db();
  await s`insert into waivers.copies (waiver_id, kind, status, detail) values (${id}, ${kind}, ${r.status}, ${r.detail})
          on conflict (waiver_id, kind) do update set status = excluded.status, detail = excluded.detail, at = now()`;
}

const mailIt = (w: SavedWaiver) => note(w.id, "email", () => mailProof(w));
const backItUp = (w: SavedWaiver) =>
  note(w.id, "backup", async () => {
    if (!backupReady()) return { status: "off", detail: "The backup store isn't connected." };
    await backUp(w);
    return { status: "done", detail: "Saved." };
  });
async function driveIt(w: SavedWaiver, eventId: string) {
  try {
    if (await driveConnected()) await toDrive(w, eventId);
  } catch (e) {
    console.error(`[waiver] drive failed for ${w.id.slice(0, 8)}:`, e instanceof Error ? e.message : e);
  }
}

/** The player's email, the backup, and the Drive copy, made after the signature is safely saved. None of them can hold up or undo it. */
export async function sendCopies(id: string, eventId: string) {
  const [w] = await getWaivers([id]);
  if (w) await Promise.all([mailIt(w), backItUp(w), driveIt(w, eventId)]);
}

/** Someone who came with a waiver on record goes in this event's folder too. */
export async function copyToEvent(ids: string[], eventId: string) {
  if (!(await driveConnected())) return;
  for (const w of await getWaivers(ids)) await driveIt(w, eventId);
}

/** Makes any copy that failed or was signed before the backup or Drive was connected. A batch at a time, so a click always finishes. */
export async function catchUp(): Promise<void> {
  const s = await db();
  const stop = Date.now() + 40_000;
  const mail = await s<{ id: string }[]>`select waiver_id as id from waivers.copies where kind = 'email' and status in ('failed', 'off') limit 100`;
  const backup = backupReady() ? await s<{ id: string }[]>`select w.id from waivers.signed w where not exists (select 1 from waivers.copies c where c.waiver_id = w.id and c.kind = 'backup' and c.status = 'done') limit 200` : [];
  const drive = (await driveConnected()) ? await missingFromDrive(200) : [];
  const all = new Map((await getWaivers([...new Set([...mail, ...backup].map((r) => r.id).concat(drive.map((d) => d.waiver_id)))])).map((w) => [w.id, w]));
  for (const job of [...mail.map((r) => () => mailIt(all.get(r.id)!)), ...backup.map((r) => () => backItUp(all.get(r.id)!)), ...drive.map((d) => () => driveIt(all.get(d.waiver_id)!, d.event_id))]) {
    if (Date.now() > stop) return;
    await job();
  }
}
