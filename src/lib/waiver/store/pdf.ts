import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { SAY, type Line } from "../screens";
import { getWording, type SavedWaiver } from "./store";
import { fullName, HIDDEN, recordNumber, signedAt, type Audience } from "./words";
import type { Wording } from "./wordings";

const SIZE: [number, number] = [612, 792];
const EDGE = 54;
const WIDE = SIZE[0] - EDGE * 2;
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

/**
 * The signed copy: the signing screens on paper, line by line in the same order, with what they filled in and checked,
 * then the date and time. Where a copy leaves a private detail out, its line stays and says so.
 */
async function draw(w: SavedWaiver, words: Wording, audience: Audience): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts = await pickFonts(doc, JSON.stringify([w.screens, words]));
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

  type Bit = { t: string; font: PDFFont };
  /** Text with **bold** marks in it, wrapped. A word too long for one line, like an endless email address, is cut across two. */
  const wrap = (text: string, size: number, width: number, heavy: boolean): Bit[][] => {
    const bits = text.split("**").flatMap((part, i) => part.split(/(?<=\s)/).filter(Boolean).flatMap((t) => {
      const font = heavy || i % 2 ? fonts.bold : fonts.plain;
      const pieces: Bit[] = [];
      let piece = "";
      for (const c of t) {
        if (piece && font.widthOfTextAtSize((piece + c).trimEnd(), size) > width) {
          pieces.push({ t: piece, font });
          piece = "";
        }
        piece += c;
      }
      return [...pieces, { t: piece, font }];
    }));
    const lines: Bit[][] = [];
    let used = Infinity;
    for (const b of bits) {
      if (used + b.font.widthOfTextAtSize(b.t.trimEnd(), size) > width) {
        lines.push([]);
        used = 0;
      }
      lines[lines.length - 1].push(b);
      used += b.font.widthOfTextAtSize(b.t, size);
    }
    return lines;
  };
  const write = (text: string, { size = 10, indent = 0, after = 6, color = INK, heavy = false, together = false, mark }: {
    size?: number; indent?: number; after?: number; color?: typeof INK; heavy?: boolean; /** Never split across two pages. */ together?: boolean; /** A box or circle in front, filled in or not. */ mark?: { on: boolean; round?: boolean };
  } = {}) => {
    const left = indent + (mark ? 18 : 0);
    const lines = wrap(text, size, WIDE - left, heavy);
    if (together || mark) need(lines.length * size * 1.35);
    lines.forEach((line, i) => {
      need(size * 1.35);
      y -= size * 1.35;
      if (i === 0 && mark) {
        const at = EDGE + indent;
        if (mark.round) page.drawCircle({ x: at + 5, y: y + 3.5, size: 5, borderWidth: 1, borderColor: INK, color: mark.on ? INK : undefined });
        else page.drawRectangle({ x: at, y: y - 1.5, width: 10, height: 10, borderWidth: 1, borderColor: INK });
        if (mark.on) page.drawText("X", { x: at + (mark.round ? 2.2 : 1.7), y: y + (mark.round ? 0.7 : 0.4), size: mark.round ? 8 : 9, font: fonts.bold, color: mark.round ? rgb(1, 1, 1) : INK });
      }
      let x = EDGE + left;
      for (const b of line) {
        page.drawText(b.t.trimEnd(), { x, y, size, font: b.font, color });
        x += b.font.widthOfTextAtSize(b.t, size);
      }
    });
    y -= after;
  };

  let version = "";
  const answer = (f: Extract<Line, { k: "field" }>) => `${f.label}: **${f.private && HIDDEN[audience].includes(f.private) ? "left out of this copy for privacy" : f.value}**`;
  write("Altered Combat", { size: 11, color: SOFT, heavy: true, after: 8 });
  const put = (line: Line, last?: Line, next?: Line) => {
    switch (line.k) {
      case "step":
        need(90);
        y -= last ? 12 : 0;
        return write(line.text, { size: 8.5, color: SOFT, after: 0 });
      case "title":
        need(70);
        y -= last && last.k !== "step" ? 10 : 0;
        return write(line.text, { size: 17, heavy: true, after: 5 });
      case "head":
        // A kid's name and birth date stay with their heading.
        need(next?.k === "field" ? 80 : 50);
        y -= last?.k === "title" ? 0 : 5;
        return write(line.text, { size: 11.5, heavy: true, after: 3 });
      case "text":
        return write(line.text, { after: 5 });
      case "notice":
        write(line.title, { heavy: true, after: 0, together: true });
        return write(line.text, { after: 6 });
      case "pick":
        return write(`**${line.title}**   ${line.text}`, { indent: 8, after: 3, color: line.on ? INK : SOFT, mark: { on: line.on, round: true } });
      case "box":
        return write(line.text, { indent: 8, after: 6, mark: { on: line.on } });
      case "field":
        // First and last name sit side by side, the way they do on the screen.
        if (line.label === SAY.last && last?.k === "field") return;
        return write(answer(line) + (line.label === SAY.first && next?.k === "field" ? `        ${answer(next)}` : ""), { indent: 8, after: 2 });
      case "person": {
        const note = HIDDEN[audience].includes("age") ? line.note?.replace(/^age \d+/, "age left out of this copy") : line.note;
        return write(`**${line.name}**${note ? ` (${note})` : ""}`, { indent: 8, after: 2 });
      }
      case "waiver":
        for (const { kind, text } of words.body) {
          if (kind !== "p") need(44);
          write(text, kind === "h2" ? { size: 12.5, after: 4, heavy: true } : kind === "h3" ? { size: 10.5, after: 2, heavy: true } : { size: 9.5, after: 7 });
        }
        return;
      case "version":
        version = line.text;
        return write(line.text, { size: 8, color: SOFT, after: 8 });
      case "agree":
        return write(words.agree, { indent: 8, after: 6, mark: { on: true } });
      case "guardian":
        return write(words.guardian, { indent: 8, after: 6, mark: { on: w.guardian } });
    }
  };
  w.screens.forEach((line, i) => put(line, w.screens[i - 1], w.screens[i + 1]));

  y -= 6;
  need(38);
  page.drawLine({ start: { x: EDGE, y }, end: { x: SIZE[0] - EDGE, y }, thickness: 0.75, color: SOFT });
  y -= 6;
  write(`Signed by ${fullName(w)}`, { size: 11, heavy: true, after: 1 });
  write(`Date signed: ${signedAt(w.signed_at)}`, { size: 11, after: 0 });

  const pages = doc.getPages();
  const foot = `${version}   |   Record ${recordNumber(w)}   |   Page `;
  pages.forEach((p, i) => p.drawText(`${foot}${i + 1} of ${pages.length}`, { x: EDGE, y: EDGE - 16, size: 8, font: fonts.plain, color: SOFT }));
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
