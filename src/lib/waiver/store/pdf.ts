import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { ageOn, arizonaToday } from "../waiver";
import { getWording, usDate, type SavedWaiver } from "./store";
import { birthDate, fullName, phone, recordNumber, signedAt, type Audience } from "./words";
import type { Wording } from "./wordings";

const SIZE: [number, number] = [612, 792];
const EDGE = 54;
const INK = rgb(0.07, 0.09, 0.12);
const SOFT = rgb(0.35, 0.39, 0.44);
type Fonts = { plain: PDFFont; bold: PDFFont };

/** Reuses each version's words across a whole event, so a big download asks for them once. */
export function pdfMaker() {
  const words = new Map<string, Promise<Wording>>();
  return async (w: SavedWaiver, audience: Audience): Promise<Uint8Array> => {
    if (!words.has(w.wording)) words.set(w.wording, getWording(w.wording));
    return draw(w, await words.get(w.wording)!, audience);
  };
}

export const waiverPdf = (w: SavedWaiver, audience: Audience) => pdfMaker()(w, audience);

/** One signed waiver: who, when, and where on top, then every word they agreed to. */
async function draw(w: SavedWaiver, words: Wording, audience: Audience): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts = await pickFonts(doc, [w.first, w.last, w.email, w.event_name ?? "", w.device, ...w.kids.flatMap((k) => [k.first, k.last]), ...words.body.map((b) => b.text)].join(" "));
  doc.setTitle(`Signed waiver, ${fullName(w)}`);
  doc.setAuthor("Altered Combat");
  doc.setCreationDate(w.signed_at);
  doc.setModificationDate(w.signed_at);

  let page: PDFPage = doc.addPage(SIZE);
  let y = SIZE[1] - EDGE;
  const need = (h: number) => {
    if (y - h < EDGE + 14) {
      page = doc.addPage(SIZE);
      y = SIZE[1] - EDGE;
    }
  };
  /** Wraps a line of text with **bold** marks in it. */
  const write = (text: string, { size = 10, indent = 0, after = 6, color = INK, heavy = false } = {}) => {
    const width = SIZE[0] - EDGE * 2 - indent;
    const bits = text.split("**").flatMap((part, i) => part.split(/(?<=\s)/).filter(Boolean).map((t) => ({ t, font: heavy || i % 2 ? fonts.bold : fonts.plain })));
    let line: typeof bits = [];
    let used = 0;
    const flush = () => {
      need(size * 1.35);
      y -= size * 1.35;
      let x = EDGE + indent;
      for (const b of line) {
        page.drawText(b.t.trimEnd(), { x, y, size, font: b.font, color });
        x += b.font.widthOfTextAtSize(b.t, size);
      }
      line = [];
      used = 0;
    };
    for (const b of bits) {
      const wide = b.font.widthOfTextAtSize(b.t.trimEnd(), size);
      if (used > 0 && used + wide > width) flush();
      line.push(b);
      used += b.font.widthOfTextAtSize(b.t, size);
    }
    if (line.length > 0) flush();
    y -= after;
  };
  const fact = (label: string, value: string) => write(`**${label}:** ${value}`, { after: 2 });

  write("Altered Combat", { size: 11, color: SOFT, after: 0, heavy: true });
  write("Signed Participant Waiver", { size: 20, after: 8, heavy: true });
  if (w.replaced_by) write("A newer copy replaced this one. It's kept exactly as it was signed.", { color: SOFT, after: 6 });

  write("Who it covers", { size: 13, after: 3, heavy: true });
  const day = arizonaToday(w.signed_at);
  if (w.plays) write(`${fullName(w)}, adult`, { indent: 10, after: 1 });
  for (const k of w.kids) write(`${fullName(k)}, ${audience === "owner" ? `born ${birthDate(k.dob)}, age ${ageOn(usDate(k.dob), day)} when signed` : "child"}`, { indent: 10, after: 1 });
  y -= 6;

  write("Proof of signing", { size: 13, after: 3, heavy: true });
  fact("Signed by", `${fullName(w)}${w.plays ? "" : ", the parent or guardian, who isn't playing"}`);
  fact("Signed", signedAt(w.signed_at));
  fact("Event", w.event_name ?? "None on record");
  fact("Waiver version", words.version);
  fact("Record number", recordNumber(w));
  if (audience === "owner") {
    fact("Mobile", phone(w.mobile));
    fact("Email", w.email);
    fact("Internet address", w.ip || "Not recorded");
    fact("Device", w.device || "Not recorded");
    if (w.offers !== null) fact("Offers and news by email", w.offers ? "Yes" : "No");
  }
  y -= 4;
  write("Boxes checked, word for word", { size: 13, after: 3, heavy: true });
  write(`[X]  ${words.agree}`, { indent: 10, after: 3 });
  if (w.guardian) write(`[X]  ${words.guardian}`, { indent: 10, after: 3 });
  y -= 6;

  write("The waiver they agreed to", { size: 13, after: 5, heavy: true });
  for (const { kind, text } of words.body) {
    if (kind !== "p") need(40);
    write(text, kind === "h2" ? { size: 12.5, after: 4, heavy: true } : kind === "h3" ? { size: 10.5, after: 2, heavy: true } : { size: 9.5, after: 7 });
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(`Record ${recordNumber(w)}, page ${i + 1} of ${pages.length}`, { x: EDGE, y: EDGE - 16, size: 8, font: fonts.plain, color: SOFT }));
  return doc.save();
}

/** The built-in PDF font covers English and Western European names. Anything past that gets one that knows more letters, so no name is lost. */
async function pickFonts(doc: PDFDocument, text: string): Promise<Fonts> {
  const plain = await doc.embedFont(StandardFonts.Helvetica);
  try {
    plain.encodeText(text.replace(/[\r\n\t]/g, " "));
    return { plain, bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  } catch {
    doc.registerFontkit(fontkit);
    const file = (name: string) => readFile(path.join(process.cwd(), "src/lib/waiver/fonts", name));
    const [a, b] = await Promise.all([file("DejaVuSans.ttf"), file("DejaVuSans-Bold.ttf")]);
    return { plain: await doc.embedFont(a, { subset: true }), bold: await doc.embedFont(b, { subset: true }) };
  }
}
