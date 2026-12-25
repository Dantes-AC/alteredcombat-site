import { ageOn, arizonaToday } from "../waiver";
import { versionLine } from "../wording";
import { personKey, usDate, type Listed } from "./store";
import { birthDate, fileName, fullName, isoDay, phone, recordNumber, signedTime, type Audience } from "./words";

/** One row for each player, for Excel or Google Sheets. The organizer's version has no birth dates, numbers, or emails. */
export function waiverList(list: Listed[], audience: Audience, event?: string): string {
  const all = audience === "owner";
  const head = ["Player", "Adult or child", "Signed by", "Signed on", "Time (Arizona)", "Signed at event", ...(event ? [`At ${event}`, "Joined the queue", "Games called for"] : []), ...(all ? ["Waiver version"] : []), "Record number", "File",
    ...(all ? ["Birth date", "Age when signed", "Mobile", "Email", "Offers by email"] : [])];
  const rows = list.flatMap((w) => {
    const day = arizonaToday(w.signed_at);
    const line = (p: Parameters<typeof personKey>[1]) => {
      const games = w.games.get(personKey(w.mobile, p));
      return games === undefined ? ["No", "0"] : ["Yes", String(games)];
    };
    const shared = (p: Parameters<typeof personKey>[1]) => [fullName(w), isoDay(w.signed_at), signedTime(w.signed_at), w.event_name ?? "", ...(event ? [w.onRecord ? "Already on record" : "Signed here", ...line(p)] : []), ...(all ? [versionLine(w.version).replace("Waiver version ", "")] : []), recordNumber(w), fileName(w)];
    const contact = [phone(w.mobile), w.email, w.offers === null ? "" : w.offers ? "Yes" : "No"];
    return [
      ...(w.plays ? [[fullName(w), "Adult", ...shared({ first: w.first, last: w.last }), ...(all ? ["", "", ...contact] : [])]] : []),
      ...w.kids.map((k) => [fullName(k), "Child", ...shared(k), ...(all ? [birthDate(k.dob), String(ageOn(usDate(k.dob), day) ?? ""), ...contact] : [])]),
    ];
  });
  // The mark at the front tells Excel the letters are UTF-8, so accents come out right.
  return "\uFEFF" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** A name that starts like a formula stays text, so opening the list can't run anything. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
