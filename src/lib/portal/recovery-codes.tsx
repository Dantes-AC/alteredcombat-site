"use client";

import { useState } from "react";
import Link from "next/link";

const btn = "inline-flex min-h-11 items-center justify-center rounded-lg border border-[#41C8F5]/60 px-4 py-2 font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10";

/** Shows recovery codes once, with Copy and Download, and an "I saved these" box before they can go on. */
export default function RecoveryCodes({ codes, next }: { codes: string[]; next: string }) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const text = `Altered Combat staff portal recovery codes\nEach code works once, if you lose your phone.\n\n${codes.join("\n")}\n`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "Altered Combat recovery codes.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-3">
      <pre className="rounded-lg bg-[#0B0F14] p-3 font-mono text-base leading-7">{codes.join("\n")}</pre>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className={btn}>{copied ? "Copied" : "Copy codes"}</button>
        <button type="button" onClick={download} className={btn}>Download codes</button>
      </div>
      <label className="flex items-center gap-3">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="h-5 w-5" />
        <span>I saved these</span>
      </label>
      {saved ? (
        <Link href={next} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#41C8F5] px-5 py-2.5 font-semibold text-[#0B0F14] hover:bg-[#6fd6f8]">Continue</Link>
      ) : (
        <button type="button" disabled className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#41C8F5] px-5 py-2.5 font-semibold text-[#0B0F14] opacity-50">Continue</button>
      )}
    </div>
  );
}
