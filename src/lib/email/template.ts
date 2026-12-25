import "server-only";
import { EMAIL, PHONE_HREF, PHONE_NUMBER } from "@/lib/constants";

/** A box with a title and one labeled line per fact. A new kind of block is added here, with its two looks in `drawBlock` and `writeBlock`. */
type Block =
  | { kind: "details"; title: string; facts: [label: string, value: string][] }
  /** The one thing to press, with a line above it that says why. */
  | { kind: "button"; lead: string; text: string; href: string };

/**
 * The one Altered Combat email design: logo, a message box, detail boxes, a fine-print line, and a footer.
 * An email that uses it says only its own words, and sends `emailHtml` and `emailText` of them.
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
/**
 * The AC alone in a white box with the same margin on all four sides, loaded from the live site (public/email).
 * Its SVG master is beside this file, with two others in dark boxes: "logo-monogram-dark", 320 by 190, and "logo-stacked", 150 by 135 with an 8px corner and the name under it.
 */
const LOGO = { src: `https://${SITE}/email/ac-monogram-tile.png`, width: 356, height: 226, corner: 12 };

function writeBlock(b: Block): string {
  switch (b.kind) {
    case "details":
      return [b.title, ...b.facts.map(([k, v]) => `${k}: ${v}`)].join("\n");
    case "button":
      return `${b.lead}\n${b.text}: ${b.href}`;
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
    case "button":
      // The color is on the cell and the padding is on the link, so all of it can be pressed, in Outlook too.
      return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;"><tr><td align="center" style="padding:4px 8px 0;${FONT}">
<p class="ink" style="margin:0 0 12px;${FONT}font-size:16px;line-height:23px;color:#0B0F14;">${safe(b.lead)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td align="center" bgcolor="#41C8F5" style="background-color:#41C8F5;border-radius:8px;">
<a href="${safe(b.href)}" style="display:inline-block;padding:13px 30px;${FONT}font-size:18px;line-height:24px;font-weight:700;color:#0B0F14;text-decoration:none;border-radius:8px;">${safe(b.text)}</a></td></tr></table>
</td></tr></table>`;
  }
}

/**
 * The designed version, by the brand guide's rules for light pages. Styles sit on each tag because many email apps drop everything else.
 * The logo has its own white box, so dark mode can't swallow its dark letters. The name shows in that box when pictures are blocked.
 */
export function emailHtml({ heading, message, blocks = [], note }: BrandEmail): string {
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
<a href="https://${SITE}" title="Altered Combat" style="display:block;max-width:${LOGO.width}px;margin:0 auto;color:#0B0F14;text-decoration:none;"><img src="${LOGO.src}" width="${LOGO.width}" height="${LOGO.height}" alt="Altered Combat" title="Altered Combat" style="display:block;width:100%;max-width:${LOGO.width}px;height:auto;min-height:120px;border:0;border-radius:${LOGO.corner}px;background-color:#FFFFFF;color:#0B0F14;${FONT}font-size:17px;line-height:24px;font-weight:700;text-align:center;"></a>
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
