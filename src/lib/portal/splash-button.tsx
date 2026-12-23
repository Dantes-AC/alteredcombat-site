"use client";

import { useFormStatus } from "react-dom";

/** Sign-in button. While the sign-in runs (and the database wakes up), the branded splash covers the screen. */
export default function SplashButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <>
      <button
        disabled={pending}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#41C8F5] px-5 py-2.5 font-semibold text-[#0B0F14] hover:bg-[#6fd6f8] disabled:opacity-50"
      >
        {label}
      </button>
      {pending && (
        <div role="status" aria-live="polite" className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-[#0B0F14] px-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/logo.png" alt="Altered Combat" className="h-20 w-auto animate-pulse" />
          <p className="text-[#ECECEC]">Signing you in&hellip;</p>
        </div>
      )}
    </>
  );
}
