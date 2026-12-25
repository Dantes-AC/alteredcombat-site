export const TZ = "America/Phoenix";

export function fmtDate(d: Date | string): string {
  return new Date(d).toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
}

export function fmtDay(d: string): string {
  // d is a plain date like 2027-01-15
  return new Date(d + "T12:00:00-07:00").toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
}

export function fmtTime(d: Date | string): string {
  return new Date(d).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}

export function fmtRange(a: Date | string, b: Date | string): string {
  return `${fmtDate(a)}, ${fmtTime(a)} to ${fmtTime(b)}`;
}

export function hoursBetween(a: Date | string, b: Date | string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;
}

/** Arizona has no daylight saving time, so local time is always UTC-7. */
export function azToDate(day: string, hhmm: string): Date {
  return new Date(`${day}T${hhmm.padStart(5, "0")}:00-07:00`);
}

export function dateOnly(d: Date | string): string {
  const v = typeof d === "string" ? d : d.toISOString();
  return v.slice(0, 10);
}

/** "Fri, Jan 8 at 7:00 AM Arizona time", for when an event opens. */
export function fmtWhen(d: Date | string): string {
  return `${fmtDate(d)} at ${fmtTime(d)} Arizona time`;
}
