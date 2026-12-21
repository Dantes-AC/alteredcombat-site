// Email open/click tracking. Events are always written to the runtime log
// (prefix AC_TRACK) and, when a Blob store is connected, saved as one small
// JSON file per event under events/<emailId>/.
export type TrackEvent = {
  id: string;
  type: "open" | "click";
  ts: string;
  url?: string;
  ua: string;
  country?: string;
  proxy: "gmail" | "apple-likely" | "none";
};

export function classify(ua: string): TrackEvent["proxy"] {
  if (/GoogleImageProxy/i.test(ua)) return "gmail";
  return "none";
}

export function safeId(raw: string): string | null {
  return /^[A-Za-z0-9_-]{6,64}$/.test(raw) ? raw : null;
}

export async function record(ev: TrackEvent) {
  console.log("AC_TRACK " + JSON.stringify(ev));
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) return;
  try {
    const { put } = await import("@vercel/blob");
    const path = `events/${ev.id}/${ev.ts.replace(/[:.]/g, "-")}-${ev.type}.json`;
    const body = JSON.stringify(ev);
    try {
      await put(path, body, { access: "private", contentType: "application/json", addRandomSuffix: true });
    } catch {
      await put(path, body, { access: "public", contentType: "application/json", addRandomSuffix: true });
    }
  } catch (e) {
    console.error("AC_TRACK_STORE_ERROR", String(e));
  }
}
