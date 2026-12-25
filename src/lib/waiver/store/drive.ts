import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db, type Sql } from "./db";
import type { SavedWaiver } from "./store";
import { waiverPdf } from "./pdf";
import { fileName, folderName } from "./words";

/** Lets the site see only the folders and files it makes itself. The rest of the owner's Drive stays out of reach. */
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const ROOT = "Signed Waivers (private, has children's birth dates)";
const API = "https://www.googleapis.com/drive/v3/files";

const app = () => {
  const id = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const secret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
};
export const driveSetUp = () => app() !== null;

async function setting(key: string): Promise<string | undefined> {
  const s = await db();
  const [row] = await s<{ value: string }[]>`select value from waivers.settings where key = ${key}`;
  return row?.value;
}
async function keep(s: Sql, key: string, value: string) {
  await s`insert into waivers.settings (key, value) values (${key}, ${value}) on conflict (key) do update set value = excluded.value`;
}

export const driveConnected = async () => driveSetUp() && Boolean(await setting("drive_key"));

export function consentUrl(redirect: string, state: string): string {
  const q = new URLSearchParams({ client_id: app()!.id, redirect_uri: redirect, response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent", state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function token(params: Record<string, string>): Promise<{ access_token: string; refresh_token?: string }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000), body: new URLSearchParams({ client_id: app()!.id, client_secret: app()!.secret, ...params }),
  });
  if (!res.ok) throw new Error(`Google didn't accept the sign-in (${res.status}).`);
  return res.json();
}

/** Ends the one-time Google sign-in. The lasting key is locked with the app's secret before it's stored. */
export async function finishConsent(code: string, redirect: string): Promise<void> {
  const got = await token({ grant_type: "authorization_code", code, redirect_uri: redirect });
  if (!got.refresh_token) throw new Error("Google didn't send a lasting key.");
  await keep(await db(), "drive_key", lock(got.refresh_token));
}

const lockKey = () => createHash("sha256").update(`waiver drive ${app()!.secret}`).digest();
function lock(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", lockKey(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}
function unlock(locked: string): string {
  const [iv, tag, body] = locked.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", lockKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

let access: { value: string; until: number } | undefined;
async function signIn(): Promise<string> {
  if (access && access.until > Date.now()) return access.value;
  const key = await setting("drive_key");
  if (!key) throw new Error("Google Drive isn't connected.");
  const got = await token({ grant_type: "refresh_token", refresh_token: unlock(key) });
  access = { value: got.access_token, until: Date.now() + 45 * 60_000 };
  return access.value;
}

class DriveError extends Error {
  constructor(readonly status: number) {
    super(`Google Drive refused it (${status}).`);
  }
}
async function call(url: string, init: RequestInit): Promise<{ id: string; trashed?: boolean }> {
  const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(20_000), headers: { ...init.headers, Authorization: `Bearer ${await signIn()}` } });
  if (!res.ok) throw new DriveError(res.status);
  return res.json();
}

const newFolder = async (name: string, parent?: string) =>
  (await call(`${API}?fields=id`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: parent ? [parent] : undefined }),
  })).id;

/** True while a folder is there and not in the trash. */
async function stillThere(id: string): Promise<boolean> {
  try {
    return !(await call(`${API}/${id}?fields=id,trashed`, { method: "GET" })).trashed;
  } catch (e) {
    if (e instanceof DriveError && e.status === 404) return false;
    throw e;
  }
}

/** The event's folder, made the first time it's needed. Two signings at once wait for each other, so there's only ever one. */
async function eventFolder(eventId: string): Promise<string> {
  const s = await db();
  return s.begin(async (sql) => {
    const tx = sql as unknown as Sql;
    await tx`select pg_advisory_xact_lock(7230146)`;
    const [event] = await tx<{ name: string; starts_on: string; drive_folder_id: string | null }[]>`select name, starts_on::text as starts_on, drive_folder_id from waivers.events where id = ${eventId}`;
    if (event.drive_folder_id && (await stillThere(event.drive_folder_id))) return event.drive_folder_id;
    const [kept] = await tx<{ value: string }[]>`select value from waivers.settings where key = 'drive_root'`;
    let root = kept?.value;
    if (!root || !(await stillThere(root))) {
      root = await newFolder(ROOT);
      await keep(tx, "drive_root", root);
    }
    const folder = await newFolder(folderName(event), root);
    await tx`update waivers.events set drive_folder_id = ${folder} where id = ${eventId}`;
    await tx`delete from waivers.drive_files where event_id = ${eventId}`;
    return folder;
  }) as Promise<string>;
}

/** Puts a waiver in an event's private folder, once. Nothing here ever shares a file or a folder. */
export async function toDrive(w: SavedWaiver, eventId: string): Promise<void> {
  const folder = await eventFolder(eventId);
  const s = await db();
  const [there] = await s`select 1 from waivers.drive_files where waiver_id = ${w.id} and event_id = ${eventId}`;
  if (there) return;
  const edge = `waiver-${randomBytes(12).toString("hex")}`;
  const about = JSON.stringify({ name: fileName(w), parents: [folder], mimeType: "application/pdf" });
  const body = Buffer.concat([
    Buffer.from(`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${about}\r\n--${edge}\r\nContent-Type: application/pdf\r\n\r\n`),
    Buffer.from(await waiverPdf(w, "owner")),
    Buffer.from(`\r\n--${edge}--`),
  ]);
  const { id } = await call("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST", headers: { "Content-Type": `multipart/related; boundary=${edge}` }, body,
  });
  await s`insert into waivers.drive_files (waiver_id, event_id, file_id) values (${w.id}, ${eventId}, ${id}) on conflict do nothing`;
}

/** Waivers that belong in an event's folder and aren't there yet. */
export async function missingFromDrive(limit: number): Promise<{ waiver_id: string; event_id: string }[]> {
  const s = await db();
  return s<{ waiver_id: string; event_id: string }[]>`select distinct v.waiver_id, v.event_id from waivers.visits v
    where not exists (select 1 from waivers.drive_files f where f.waiver_id = v.waiver_id and f.event_id = v.event_id) limit ${limit}`;
}
export async function driveFolders(): Promise<Map<string, string>> {
  const s = await db();
  return new Map((await s<{ id: string; f: string }[]>`select id, drive_folder_id as f from waivers.events where drive_folder_id is not null`).map((r) => [r.id, r.f]));
}
