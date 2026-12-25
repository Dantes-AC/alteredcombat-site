import "server-only";
import { isPreview } from "./db";
import type { SavedWaiver } from "./store";
import { waiverPdf } from "./pdf";
import { emailFileName, fullName, recordNumber, signedAt } from "./words";

export const SUBJECT = "Waiver signature confirmation";

/** The player's own proof that they signed: a short note with the signed waiver attached. No birth dates, since an email can land in the wrong inbox. */
export function proofText(w: SavedWaiver): string {
  const covers = [...(w.plays ? [fullName(w)] : []), ...w.kids.map(fullName)];
  return `Your waiver has been signed. You can find your signed waiver attached.

Covers: ${new Intl.ListFormat("en-US").format(covers)}
Signed by: ${fullName(w)}
Signed: ${signedAt(w.signed_at)}
Event: ${w.event_name ?? "None on record"}
Waiver version: ${w.version}
Record number: ${recordNumber(w)}

If you didn't sign this, reply to this email and tell us.

Altered Combat
www.alteredcombat.com`;
}

const from = () => process.env.WAIVER_MAIL_FROM || process.env.MAIL_FROM;

/** On the preview, only Altered Combat's own addresses get a real email. Everyone else's stays on the owner's page to read. */
export function mayMail(to: string): boolean {
  return !isPreview() || /@alteredcombat\.com$/i.test(to.trim());
}

export async function mailProof(w: SavedWaiver): Promise<{ status: "done" | "held" | "off"; detail: string }> {
  if (!mayMail(w.email)) return { status: "held", detail: "Preview, so nothing was sent." };
  if (!process.env.RESEND_API_KEY || !from()) return { status: "off", detail: "Email isn't connected." };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    // The same waiver never goes out twice, even when a send is tried again.
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `waiver-${w.id}` },
    body: JSON.stringify({
      from: from(), to: [w.email], subject: SUBJECT, text: proofText(w), reply_to: process.env.MAIL_REPLY_TO || undefined,
      attachments: [{ filename: emailFileName(w), content: Buffer.from(await waiverPdf(w, "limited")).toString("base64"), content_type: "application/pdf" }],
    }),
    cache: "no-store", signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Resend refused it (${res.status}).`);
  return { status: "done", detail: "Sent." };
}
