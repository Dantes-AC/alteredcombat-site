import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { EMAIL, PHONE_HREF, PHONE_NUMBER } from "@/lib/constants";

/** A box with a title and one labeled line per fact. A new kind of block is added here, with its two looks in `drawBlock` and `writeBlock`. */
type Block = { kind: "details"; title: string; facts: [label: string, value: string][] };

/**
 * The one Altered Combat email design: logo, a message box, detail boxes, a fine-print line, and a footer.
 * An email that uses it says only its own words. It sends `html`, `text`, and `logoFile()` among its attachments.
 * A page or route that sends one needs "./src/lib/email/*.png" in next.config's outputFileTracingIncludes.
 */
export type BrandEmail = {
  /** The first box: what happened, and what to do about it. */
  heading: string;
  message: string[];
  /** Everything between the message and the fine print, in the order it shows. */
  blocks?: Block[];
  /** Small print under the boxes. */
  note?: string;
};

const SITE = "www.alteredcombat.com";
const LOGO_ID = "altered-combat-logo";
/** The AC alone in a white box with the same margin on all four sides. Also here: "logo-monogram-dark.png", 320 by 190, and "logo-stacked.png", 150 by 135 with an 8px corner and the name under it, both in dark boxes. Each has its SVG master beside it. */
const LOGO = { file: "logo-monogram-light.png", width: 356, height: 226, corner: 12 };
const logo = async () => (await readFile(path.join(process.cwd(), "src/lib/email", LOGO.file))).toString("base64");

/** The logo travels inside the email, so there's nothing to load from the web. In Resend's attachment format. */
export const logoFile = async () => ({ filename: "altered-combat.png", content: await logo(), content_type: "image/png", content_id: LOGO_ID });

function writeBlock(b: Block): string {
  switch (b.kind) {
    case "details":
      return [b.title, ...b.facts.map(([k, v]) => `${k}: ${v}`)].join("\n");
  }
}

/** The plain version, for email apps that show no design. */
export function emailText({ heading, message, blocks = [], note }: BrandEmail): string {
  return [
    [heading, ...message].join("\n"),
    ...blocks.map(writeBlock),
    ...(note ? [note] : []),
    ["Altered Combat", PHONE_NUMBER, EMAIL, SITE].join("\n"),
  ].join("\n\n");
}

const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Few email apps load Saira, so close plain fonts stand in. */
const FONT = "font-family:Saira,Bahnschrift,Roboto,'Helvetica Neue',Arial,sans-serif;";

/** An outlined box. `lines` are HTML already made safe. */
const box = (main: boolean, title: string, lines: string[]) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="box${main ? " main" : ""}" style="border:${main ? "2px solid #41C8F5" : "1px solid #D5DAE0"};border-radius:10px;border-collapse:separate;margin:0 0 16px;"><tr><td style="padding:20px 22px;${FONT}">
<h2 class="title" style="margin:0 0 8px;${FONT}font-size:20px;line-height:26px;font-weight:700;color:#0C7499;">${safe(title)}</h2>${lines.map((l, i) => `
<p class="ink" style="margin:0 0 ${i === lines.length - 1 ? 0 : 6}px;${FONT}font-size:16px;line-height:23px;color:#0B0F14;overflow-wrap:anywhere;">${l}</p>`).join("")}
</td></tr></table>`;

function drawBlock(b: Block): string {
  switch (b.kind) {
    case "details":
      return box(false, b.title, b.facts.map(([k, v]) => `<strong>${safe(k)}:</strong> ${safe(v)}`));
  }
}

/**
 * The designed version, by the brand guide's rules for light pages. Styles sit on each tag because many email apps drop everything else.
 * The logo is on a dark tile, which reads on light and dark. Its box stays dark with the name in it when pictures are blocked.
 */
export function emailHtml({ heading, message, blocks = [], note }: BrandEmail, logoSrc = `cid:${LOGO_ID}`): string {
  const link = (href: string, text: string) => `<a class="title" href="${href}" style="color:#0C7499;text-decoration:underline;white-space:nowrap;">${text}</a>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${safe(heading)}</title>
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
<a href="https://${SITE}" title="Altered Combat" style="display:block;max-width:${LOGO.width}px;margin:0 auto;color:#0B0F14;text-decoration:none;"><img src="${logoSrc}" width="${LOGO.width}" height="${LOGO.height}" alt="Altered Combat" title="Altered Combat" style="display:block;width:100%;max-width:${LOGO.width}px;height:auto;min-height:120px;border:0;border-radius:${LOGO.corner}px;background-color:#FFFFFF;color:#0B0F14;${FONT}font-size:17px;line-height:24px;font-weight:700;text-align:center;"></a>
</td></tr>
<tr><td style="padding:0 18px 8px;">${box(true, heading, message.map(safe))}
${blocks.map(drawBlock).join("\n")}${note ? `
<p class="soft" style="margin:0 4px 18px;${FONT}font-size:14px;line-height:20px;color:#4A5562;">${safe(note)}</p>` : ""}
</td></tr>
<tr><td align="center" class="foot" style="padding:18px 16px 20px;background-color:#F4F6F8;border-radius:0 0 13px 13px;${FONT}font-size:14px;line-height:24px;color:#4A5562;">
<strong class="ink" style="font-size:16px;color:#0B0F14;">Altered Combat</strong><br>
${link(PHONE_HREF, PHONE_NUMBER)} &nbsp; ${link(`mailto:${EMAIL}`, EMAIL)} &nbsp; ${link(`https://${SITE}`, SITE)}
</td></tr></table>
</td></tr></table>
</body></html>`;
}

/** The email with its picture built in, to show on a page. */
export const emailPreview = async (e: BrandEmail) => emailHtml(e, `data:image/png;base64,${await logo()}`);
