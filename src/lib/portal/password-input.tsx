"use client";

import { useState } from "react";

/** Password box with an eye button on the right. Hidden by default (closed eye); a tap shows the password. */
export default function PasswordInput({ name, required, autoComplete, className }: {
  name: string; required?: boolean; autoComplete?: string; className: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input
        className={`${className} pr-12 [&::-ms-reveal]:hidden`}
        name={name}
        type={shown ? "text" : "password"}
        required={required}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-gray-400 hover:text-[#41C8F5] focus:text-[#41C8F5] focus:outline-none"
      >
        {shown ? (
          // Open eye: password showing
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        ) : (
          // Closed eye with lashes: password hidden
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 10c2.5 3.5 6 5.5 10 5.5s7.5-2 10-5.5" />
            <path d="M5 13.6 3.3 16" />
            <path d="M9.2 15.2 8.5 18" />
            <path d="M14.8 15.2l.7 2.8" />
            <path d="M19 13.6l1.7 2.4" />
          </svg>
        )}
      </button>
    </span>
  );
}
