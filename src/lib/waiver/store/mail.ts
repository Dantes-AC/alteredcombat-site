import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { EMAIL, PHONE_HREF, PHONE_NUMBER } from "@/lib/constants";
import { isPreview } from "./db";
import type { SavedWaiver } from "./store";
import { waiverPdf } from "./pdf";
import { emailFileName, fullName, recordNumber, signedAt } from "./words";

export const SUBJECT = "Waiver signature confirmation";

const HEADING = "Your waiver has been signed";
const LINE = "You can find your signed waiver attached.";
const WRONG = "If you didn't sign this, reply to this email and tell us.";
const SITE = "www.alteredcombat.com";

/** The same few lines in both versions of the email. No waiver version and no birth dates, since an email can land in the wrong inbox. */
const facts = (w: SavedWaiver): [string, string][] => [
  ["Covers", new Intl.ListFormat("en-US").format([...(w.plays ? [fullName(w)] : []), ...w.kids.map(fullName)])],
  ["Signed by", fullName(w)],
  ["Signed", signedAt(w.signed_at)],
  ["Event", w.event_name ?? "None on record"],
  ["Record number", recordNumber(w)],
];

/** The plain version, for email apps that show no design. */
export const proofText = (w: SavedWaiver) => `${HEADING}
${LINE}

Participant Waiver
${facts(w).map(([k, v]) => `${k}: ${v}`).join("\n")}

${WRONG}

Altered Combat
${PHONE_NUMBER}
${EMAIL}
${SITE}`;

const LOGO_ID = "altered-combat-logo";
const logo = () => readFile(path.join(process.cwd(), "src/lib/waiver/brand/tile.png"));
const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The branded version, by the brand guide's rules for light pages. Styles sit on each tag because many email apps drop everything else.
 * Few email apps load Saira, so close plain fonts stand in. The logo is the black tile, which reads on light and dark, and its box
 * stays black with the name in it when pictures are blocked.
 */
export function proofHtml(w: SavedWaiver, logoSrc = `cid:${LOGO_ID}`): string {
  const font = "font-family:Saira,Bahnschrift,Roboto,'Helvetica Neue',Arial,sans-serif;";
  const box = (edge: string, title: string, rows: string) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="box" style="border:${edge};border-radius:10px;border-collapse:separate;margin:0 0 16px;"><tr><td style="padding:20px 22px;${font}">
<h2 class="title" style="margin:0 0 8px;${font}font-size:20px;line-height:26px;font-weight:700;color:#0C7499;">${title}</h2>${rows}
</td></tr></table>`;
  const p = (html: string, gap = 6) => `
<p class="ink" style="margin:0 0 ${gap}px;${font}font-size:16px;line-height:23px;color:#0B0F14;overflow-wrap:anywhere;">${html}</p>`;
  const link = (href: string, text: string) => `<a class="title" href="${href}" style="color:#0C7499;text-decoration:underline;white-space:nowrap;">${text}</a>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${HEADING}</title>
<style>
:root{color-scheme:light dark}
@media (prefers-color-scheme:dark){
.page{background-color:#0B0F14!important}.card{background-color:#1A2129!important;border-color:#3A4652!important}.box{border-color:#3A4652!important}
.main{border-color:#41C8F5!important}.ink{color:#ECECEC!important}.soft{color:#B8C2CC!important}.title{color:#41C8F5!important}.foot{background-color:#11171D!important}
}
</style></head>
<body class="page" style="margin:0;padding:0;background-color:#FFFFFF;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="page" style="background-color:#FFFFFF;"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="max-width:700px;background-color:#FFFFFF;border:1px solid #D5DAE0;border-radius:14px;border-collapse:separate;overflow:hidden;">
<tr><td align="center" style="padding:26px 20px 22px;">
<img src="${logoSrc}" width="120" height="120" alt="Altered Combat" style="display:block;width:120px;height:120px;border:0;border-radius:18px;background-color:#0B0F14;color:#ECECEC;${font}font-size:17px;line-height:24px;font-weight:700;text-align:center;">
</td></tr>
<tr><td style="padding:0 18px 8px;">${box("2px solid #41C8F5", HEADING, p(LINE, 0)).replace('class="box"', 'class="box main"')}
${box("1px solid #D5DAE0", "Participant Waiver", facts(w).map(([k, v], i, all) => p(`<strong>${k}:</strong> ${safe(v)}`, i === all.length - 1 ? 0 : 6)).join(""))}
<p class="soft" style="margin:0 4px 18px;${font}font-size:14px;line-height:20px;color:#4A5562;">${WRONG}</p>
</td></tr>
<tr><td align="center" class="foot" style="padding:18px 16px 20px;background-color:#F4F6F8;border-radius:0 0 13px 13px;${font}font-size:14px;line-height:24px;color:#4A5562;">
<strong class="ink" style="font-size:16px;color:#0B0F14;">Altered Combat</strong><br>
${link(PHONE_HREF, PHONE_NUMBER)} &nbsp; ${link(`mailto:${EMAIL}`, EMAIL)} &nbsp; ${link(`https://${SITE}`, SITE)}
</td></tr></table>
</td></tr></table>
</body></html>`;
}

/** The email with its picture built in, for the owner's page. */
export const proofPreview = async (w: SavedWaiver) => proofHtml(w, `data:image/png;base64,${(await logo()).toString("base64")}`);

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
      from: from(), to: [w.email], subject: SUBJECT, html: proofHtml(w), text: proofText(w), reply_to: process.env.MAIL_REPLY_TO || undefined,
      attachments: [
        { filename: emailFileName(w), content: Buffer.from(await waiverPdf(w, "player")).toString("base64"), content_type: "application/pdf" },
        // Shown in the email itself, so there's nothing to load from the web.
        { filename: "altered-combat.png", content: (await logo()).toString("base64"), content_type: "image/png", content_id: LOGO_ID },
      ],
    }),
    cache: "no-store", signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Resend refused it (${res.status}).`);
  return { status: "done", detail: "Sent." };
}
