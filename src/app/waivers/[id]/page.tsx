import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { isFirst, isLast, type Line } from "@/lib/waiver/screens";
import { ownerOnly } from "@/lib/waiver/store/guard";
import { getWaivers, getWording, type SavedWaiver } from "@/lib/waiver/store/store";
import { fullName, recordNumber, signedAt } from "@/lib/waiver/store/words";
import type { Wording } from "@/lib/waiver/store/wordings";
import { cardCls, headingCls } from "../../play/parts";

const saira = localFont({ src: [{ path: "../../../lib/waiver/fonts/Saira-Regular.ttf", weight: "400" }, { path: "../../../lib/waiver/fonts/Saira-Bold.ttf", weight: "700" }] });
const linkCls = "text-[#41C8F5] underline underline-offset-2 hover:text-[#6fd6f8]";

/** The owner's view of one signed waiver: the same document as the PDF, a button to download it, and the signing details kept off it. */
export default async function WaiverPage({ params }: { params: Promise<{ id: string }> }) {
  await ownerOnly();
  const [w] = await getWaivers([(await params).id]);
  if (!w) notFound();
  const words = await getWording(w.wording);
  return (
    <>
      <div className="print:hidden">
        <p><Link className={linkCls} href="/waivers">Back to signed waivers</Link></p>
        <h1 className={`mt-3 ${headingCls}`}>{fullName(w)}&apos;s waiver</h1>
        {w.replaced_by && <p className="mt-2 font-semibold text-amber-300">Replaced by a newer copy. <a className={linkCls} href={`/waivers/${w.replaced_by}`}>Open the newer one</a></p>}
        <a href={`/waivers/${w.id}/pdf`} download className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-lg bg-[#41C8F5] px-5 font-bold text-[#0B0F14] hover:bg-[#6fd6f8]">
          <Download aria-hidden className="h-5 w-5" /> Download PDF
        </a>
      </div>
      <Paper w={w} words={words} />
      <details className={`mt-5 print:hidden ${cardCls}`}>
        <summary className="cursor-pointer font-semibold text-white">Signing details</summary>
        <p className="mt-2 text-sm text-gray-300">Only you see these. They aren&apos;t on the signed waiver or the player&apos;s copy, and they help if someone says they never signed.</p>
        <dl className="mt-3 space-y-2 text-[#ECECEC]">
          <div><dt className="text-sm text-gray-300">Internet address</dt><dd className="break-all">{w.ip || "Not recorded"}</dd></div>
          <div><dt className="text-sm text-gray-300">Phone or computer used</dt><dd className="break-words">{w.device || "Not recorded"}</dd></div>
        </dl>
      </details>
    </>
  );
}

/** The signed copy on screen. It's written from the same saved lines as the PDF, in the same order. */
async function Paper({ w, words }: { w: SavedWaiver; words: Wording }) {
  const logo = (await readFile(path.join(process.cwd(), "src/lib/waiver/brand/lockup.png"))).toString("base64");
  return (
    <article aria-label="Signed waiver" className={`${saira.className} mt-5 rounded-lg bg-white px-5 py-6 text-base leading-relaxed text-[#0B0F14] sm:px-9 sm:py-8`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the logo is in the page itself, so there's nothing to load */}
      <img src={`data:image/png;base64,${logo}`} alt="Altered Combat" width={200} height={36} />
      {w.screens.map((line, i) => <Shown key={i} line={line} last={w.screens[i - 1]} next={w.screens[i + 1]} words={words} />)}
      <div className="mt-6 border-t border-[#4A5562] pt-3 text-base">
        <p className="font-bold">Signed by {fullName(w)}</p>
        <p>Date signed: {signedAt(w.signed_at)}</p>
      </div>
      <p className="mt-6 text-xs text-[#4A5562]">{w.screens.find((l) => l.k === "version")?.text} | Record {recordNumber(w)}</p>
    </article>
  );
}

const bold = (text: string) => text.split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

function Shown({ line, last, next, words }: { line: Line; last?: Line; next?: Line; words: Wording }) {
  switch (line.k) {
    case "step": return <p className="mt-6 text-xs text-[#4A5562]">{line.text}</p>;
    case "title": return <h2 className={`text-2xl font-bold text-[#0C7499] ${last && last.k !== "step" ? "mt-5" : ""}`}>{line.text}</h2>;
    case "head": return <h3 className="mt-3 text-lg font-bold">{line.text}</h3>;
    case "text": return <p className="mt-1">{line.text}</p>;
    case "notice": return <p className="mt-2"><strong className="block">{line.title}</strong>{line.text}</p>;
    case "pick": return <Mark on={line.on} round><strong>{line.title}</strong>&ensp;{line.text}</Mark>;
    case "box": return <Mark on={line.on}>{line.text}</Mark>;
    case "field":
      // First and last name sit side by side, the way they do on the screen.
      if (isLast(line.label) && last?.k === "field") return null;
      return (
        <p className="mt-0.5 flex flex-wrap gap-x-8 pl-2">
          {[line, ...(isFirst(line.label) && next?.k === "field" ? [next] : [])].map((f) => <span key={f.label} className="min-w-0 break-words">{f.label}: <strong>{f.value}</strong></span>)}
        </p>
      );
    case "person": return <p className="mt-0.5 pl-2"><strong>{line.name}</strong>{line.note && ` (${line.note})`}</p>;
    case "waiver":
      return words.body.map(({ kind, text }, i) =>
        kind === "h2" ? <h3 key={i} className="mt-3 text-lg font-bold">{text}</h3>
        : kind === "h3" ? <h4 key={i} className="mt-3 font-bold">{text}</h4>
        : <p key={i} className="mt-1">{bold(text)}</p>);
    case "version": return <p className="mt-2 text-xs text-[#4A5562]">{line.text}</p>;
    case "agree": return <Mark on>{words.agree}</Mark>;
    case "guardian": return <Mark on>{words.guardian}</Mark>;
  }
}

function Mark({ on, round, children }: { on: boolean; round?: boolean; children: ReactNode }) {
  return (
    <p className="mt-2 flex gap-3 pl-2">
      <span role="img" aria-label={on ? "Checked" : "Not checked"} className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center border border-[#0B0F14] text-xs font-bold leading-none ${round ? "rounded-full" : ""} ${on && round ? "bg-[#0B0F14] text-white" : ""}`}>{on && "X"}</span>
      <span className={!on && round ? "text-[#4A5562]" : ""}>{children}</span>
    </p>
  );
}
