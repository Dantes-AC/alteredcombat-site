import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { headers } from "next/headers";
import QRCode from "qrcode";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import type { WaiverEvent } from "./store";

/** Where an event's QR code goes: the signing page, with the event in the link, so the waiver is filed under it. */
export async function eventLink(event: WaiverEvent): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "www.alteredcombat.com";
  return `${/^localhost/.test(host) ? "http" : "https"}://${host}/play?e=${encodeURIComponent(event.code)}`;
}

/** Medium correction, so it still scans with a crease or a smudge. */
const LEVEL = { errorCorrectionLevel: "M" } as const;

export function qrPath(url: string): { path: string; size: number } {
  const { data, size } = QRCode.create(url, LEVEL).modules;
  let path = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) path += `M${x} ${y}h1v1h-1z`;
  return { path, size };
}

export const qrPng = (url: string): Promise<Buffer> => QRCode.toBuffer(url, { ...LEVEL, type: "png", width: 1500, margin: 4 });

/** A one-page sign to print: the event, the code as big as the page allows, and what it's for. */
export async function qrSign(event: WaiverEvent, days: string, url: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`QR code, ${event.name}`);
  doc.registerFontkit(fontkit);
  const file = (name: string) => readFile(path.join(process.cwd(), "src/lib/waiver", name));
  const [bold, plain] = [await doc.embedFont(await file("fonts/Saira-Bold.ttf"), { subset: true }), await doc.embedFont(await file("fonts/Saira-Regular.ttf"), { subset: true })];
  const page = doc.addPage([612, 792]);
  // The brand font can't spell every name. Anything it doesn't know is left out of the sign, never the code.
  const known = new Set(plain.getCharacterSet());
  const middle = (text: string, y: number, size: number, font = bold) => {
    const t = [...text].filter((c) => known.has(c.codePointAt(0)!)).join("");
    const fit = Math.min(size, (size * 504) / font.widthOfTextAtSize(t || " ", size));
    page.drawText(t, { x: (612 - font.widthOfTextAtSize(t, fit)) / 2, y, size: fit, font, color: rgb(11 / 255, 15 / 255, 20 / 255) });
  };
  middle("Scan to sign your waiver", 690, 40);
  page.drawImage(await doc.embedPng(await qrPng(url)), { x: 66, y: 180, width: 480, height: 480 });
  middle(event.name, 138, 24);
  middle(days, 112, 16, plain);
  const logo = await doc.embedPng(await file("brand/lockup.png"));
  page.drawImage(logo, { x: (612 - 216) / 2, y: 40, width: 216, height: (216 * logo.height) / logo.width });
  return doc.save();
}
