"use client";

import { useEffect, useState } from "react";

type Challenge = { salt: string; challenge: string; max: number; expires: number; sig: string; issued: number };

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Solves the sign-up form's built-in puzzle in the background. Nobody has to click anything. */
export default function PowField({ challenge }: { challenge: Challenge }) {
  const [value, setValue] = useState("");
  useEffect(() => {
    let stop = false;
    (async () => {
      for (let n = 0; n <= challenge.max && !stop; n++) {
        if ((await sha256Hex(challenge.salt + n)) === challenge.challenge) {
          if (!stop) setValue(JSON.stringify({ ...challenge, number: n }));
          return;
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, [challenge]);
  return (
    <>
      <input type="hidden" name="pow" value={value} />
      <SubmitButton ready={Boolean(value)} />
    </>
  );
}

function SubmitButton({ ready }: { ready: boolean }) {
  return (
    <button
      disabled={!ready}
      className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#41C8F5] px-5 py-2.5 font-semibold text-[#0B0F14] hover:bg-[#6fd6f8] disabled:opacity-50"
    >
      {ready ? "Request account" : "Getting the form ready…"}
    </button>
  );
}
