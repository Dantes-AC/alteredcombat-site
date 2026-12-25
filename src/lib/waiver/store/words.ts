import { formatPhone } from "@/lib/line/phone";
import type { SavedWaiver } from "./store";

/** Who a copy is for: the owner, the player who gets it by email, or an event's organizer. */
export type Audience = "owner" | "player" | "organizer";
/** What each copy leaves out. An email can land in the wrong inbox, so it has no birth dates. To put them in, take "dob" off that line. */
export const HIDDEN: Record<Audience, ("dob" | "age" | "mobile" | "email")[]> = {
  owner: [],
  player: ["dob"],
  organizer: ["dob", "age", "mobile", "email"],
};

const AZ = "America/Phoenix";
export const signedDay = (d: Date) => d.toLocaleDateString("en-US", { timeZone: AZ, weekday: "long", month: "long", day: "numeric", year: "numeric" });
export const signedTime = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: AZ, hour: "numeric", minute: "2-digit" });
export const signedAt = (d: Date) => `${signedDay(d)} at ${signedTime(d)} Arizona time`;
export const shortWhen = (d: Date) => d.toLocaleString("en-US", { timeZone: AZ, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
export const isoDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: AZ }).format(d);

export const fullName = (p: { first: string; last: string }) => `${p.first} ${p.last}`;
export const phone = (n: string) => formatPhone(n);
export const birthDate = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}/${iso.slice(0, 4)}`;
/** Short enough to read out loud, long enough to find the right one. */
export const recordNumber = (w: { id: string }) => w.id.slice(0, 8).toUpperCase();

/** Safe on any computer: "2026-12-24 Lopez Dana 3F2A9C10.pdf". */
export function fileName(w: SavedWaiver): string {
  const clean = (s: string) => s.normalize("NFKD").replace(/[^A-Za-z0-9 '-]/g, "").trim() || "Name";
  return `${isoDay(w.signed_at)} ${clean(w.last)} ${clean(w.first)} ${recordNumber(w)}.pdf`;
}
/** The name on the attachment a player gets: waiver-alteredcombat-dana-2026-12-24.pdf. */
export const emailFileName = (w: SavedWaiver) =>
  `waiver-alteredcombat-${w.first.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "signed"}-${isoDay(w.signed_at)}.pdf`;
export const folderName = (e: { name: string; starts_on: string }) => `${e.starts_on} ${e.name.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim()}`;
/** "Dec 24, 2026 to Jan 31, 2027". */
export function eventDays(e: { starts_on: string; ends_on: string }): string {
  const day = (d: string) => new Date(`${d}T12:00:00-07:00`).toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric", year: "numeric" });
  return e.starts_on === e.ends_on ? day(e.starts_on) : `${day(e.starts_on)} to ${day(e.ends_on)}`;
}
