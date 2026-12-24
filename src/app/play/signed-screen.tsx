"use client";

import { useEffect, useState, type ReactNode, type Ref } from "react";
import { Check, Copy } from "lucide-react";
import type { SignedCopy } from "@/lib/waiver/waiver";
import { emailStatus, type EmailStatus } from "./actions";
import { cardCls, ghostCls, headingCls } from "./parts";

/** Checks for about 25 seconds. A send almost always finishes in one or two. */
const LOOKS = [600, 900, 1500, 2000, 3000, 4000, 6000, 7000];

/** The confirmation right after signing: it's saved, where the copy went, and whether anyone else has to sign. */
export default function SignedScreen({ copy, typedEmail, eventCode, headingRef, children, onAnother }: {
  copy: SignedCopy;
  /** The address as it was just typed, so a typo is easy to spot. Someone signing a new copy didn't type one, so they see part of it. */
  typedEmail?: string;
  eventCode: string; headingRef: Ref<HTMLHeadingElement>; children: ReactNode; onAnother: () => void;
}) {
  const [email, setEmail] = useState<EmailStatus | null>(null);
  const [link, setLink] = useState<"" | "copied" | "failed">("");

  useEffect(() => {
    let stop = false;
    (async () => {
      for (const wait of LOOKS) {
        await new Promise((r) => setTimeout(r, wait));
        if (stop) return;
        const now = await emailStatus(copy.id).catch(() => null);
        if (stop) return;
        if (now) setEmail(now);
        if (now && now.status !== "sending") return;
      }
    })();
    return () => { stop = true; };
  }, [copy.id]);

  const url = () => `${window.location.origin}/play?e=${encodeURIComponent(eventCode)}`;
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url());
      setLink("copied");
    } catch {
      setLink("failed");
    }
  }

  const to = typedEmail?.trim() || email?.to;
  return (
    <div className="space-y-3">
      <section className={`${cardCls} py-7 text-center`}>
        <span aria-hidden className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-400/20"><Check className="h-9 w-9 text-green-400" strokeWidth={3} /></span>
        <h1 ref={headingRef} tabIndex={-1} className={`mt-4 ${headingCls}`}>Waiver signed!</h1>
        <p role="status" className="mt-2 break-words text-lg text-[#ECECEC]">
          {!email || email.status === "sending" ? <>Your waiver is saved. We&apos;re emailing you a copy{to && <> at <strong className="text-white">{to}</strong></>}.</>
            : email.status === "sent" ? <>We sent your signed waiver to <strong className="text-white">{to}</strong>.</>
            : email.status === "preview" ? <>Your waiver is saved. This preview doesn&apos;t email {to}.</>
            : <>Your waiver is saved, but our email to <strong className="text-white">{to}</strong> didn&apos;t go out. You can still play.</>}
        </p>
        {children}
      </section>
      <section className={cardCls}>
        <h2 className="text-lg font-semibold text-white">Does anyone else have to sign?</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
          <button type="button" className={`${ghostCls} gap-2 px-3`} onClick={copyLink}>
            {link === "copied" ? <Check aria-hidden className="h-5 w-5" /> : <Copy aria-hidden className="h-5 w-5" />} {link === "copied" ? "Link copied" : "Copy link"}
          </button>
          <button type="button" className={`${ghostCls} px-3`} onClick={onAnother}>Sign another waiver</button>
        </div>
        <p role="status" className="sr-only">{link === "copied" ? "Link copied." : ""}</p>
        {link === "failed" && <p className="mt-2 break-all text-sm text-[#ECECEC]">Your phone wouldn&apos;t copy it. Here&apos;s the link: {url()}</p>}
      </section>
    </div>
  );
}
