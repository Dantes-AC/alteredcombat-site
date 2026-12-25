import Link from "next/link";
import type { ReactNode } from "react";
import PhoneInput from "./phone-input";
import { WORK_TEXTS_LABEL, WORK_TEXTS_FINE_PRINT } from "./phone";
import WorkTextsBox from "./work-texts-box";
import PasswordInput from "./password-input";
import { flashIsOurs } from "./flash";

export function Shell({ title, children, back, action }: { title: string; children: ReactNode; back?: { href: string; label: string }; action?: ReactNode }) {
  return (
    <main className="min-h-[70vh] bg-[#0B0F14] px-4 pb-10 pt-28 sm:pb-12 sm:pt-32">
      <div className="mx-auto w-full max-w-3xl">
        {back && (
          <Link href={back.href} className="mb-4 inline-block text-sm text-[#41C8F5] hover:underline">
            &larr; {back.label}
          </Link>
        )}
        <div className="mb-6 flex items-center justify-between gap-3">
          <h1 className="min-w-0 text-[26px] font-semibold uppercase leading-tight tracking-[0.02em] text-white sm:text-[32px]">{title}</h1>
          {action}
        </div>
        <div className="space-y-5">{children}</div>
      </div>
    </main>
  );
}

export function Card({ title, children, tone }: { title?: ReactNode; children: ReactNode; tone?: "alert" | "ok" }) {
  const border = tone === "alert" ? "border-[#D62828]/70" : tone === "ok" ? "border-[#41C8F5]/60" : "border-white/10";
  return (
    <section className={`rounded-xl border ${border} bg-[#1A2129] p-4 sm:p-5`}>
      {title && <h2 className="mb-3 text-lg font-semibold text-white">{title}</h2>}
      <div className="space-y-3 text-[#ECECEC]">{children}</div>
    </section>
  );
}

export function Notice({ kind, children }: { kind: "error" | "ok" | "info"; children: ReactNode }) {
  const cls =
    kind === "error"
      ? "border-[#D62828]/70 bg-[#D62828]/10 text-red-100"
      : kind === "ok"
        ? "border-[#41C8F5]/60 bg-[#0C7499]/20 text-cyan-50"
        : "border-white/15 bg-white/5 text-[#ECECEC]";
  return <p role={kind === "error" ? "alert" : "status"} className={`rounded-lg border px-3 py-2 text-sm ${cls}`}>{children}</p>;
}

export const inputCls =
  "w-full rounded-lg border border-white/15 bg-[#0B0F14] px-3 py-3 text-base text-white placeholder:text-gray-500 focus:border-[#41C8F5] focus:outline-none";
export const labelCls = "mb-1 block text-sm font-medium text-[#ECECEC]";
export const btnCls =
  "inline-flex min-h-11 items-center justify-center rounded-lg bg-[#41C8F5] px-5 py-2.5 font-semibold text-[#0B0F14] hover:bg-[#6fd6f8] disabled:opacity-50";
export const btnGhostCls =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-[#41C8F5]/60 px-4 py-2 font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10";
export const btnDangerCls =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-[#D62828]/70 px-4 py-2 font-semibold text-red-200 hover:bg-[#D62828]/15";

export function Field({ label, name, type = "text", required, autoComplete, defaultValue, hint, min, max, step }: {
  label: string; name: string; type?: string; required?: boolean; autoComplete?: string; defaultValue?: string | number; hint?: string;
  min?: string | number; max?: string | number; step?: string | number;
}) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {type === "password" ? (
        <PasswordInput className={inputCls} name={name} required={required} autoComplete={autoComplete} />
      ) : (
        <input className={inputCls} name={name} type={type} required={required} autoComplete={autoComplete} defaultValue={defaultValue}
          min={min} max={max} step={step} />
      )}
      {hint && <span className="mt-1 block text-xs text-gray-400">{hint}</span>}
    </label>
  );
}

export async function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const err = typeof sp.error === "string" ? sp.error : undefined;
  const ok = typeof sp.ok === "string" ? sp.ok : undefined;
  // Only messages the site wrote itself show up, never text added to a link by someone else.
  if (!(await flashIsOurs(ok, err, typeof sp.fs === "string" ? sp.fs : undefined))) return null;
  return (
    <>
      {err && <Notice kind="error">{err}</Notice>}
      {ok && <Notice kind="ok">{ok}</Notice>}
    </>
  );
}

export function NotReady() {
  return (
    <Shell title="Staff portal">
      <Card>
        <p>The staff portal is being set up and isn&apos;t open yet.</p>
      </Card>
    </Shell>
  );
}

/**
 * Mobile number (required), with the work-texts box crew tick themselves.
 * It starts unchecked, and the form works either way. On account setup, leaving it off shows a warning first.
 */
export function PhoneField({ phone, consent, warnIfOff }: { phone?: string; consent?: boolean; warnIfOff?: boolean }) {
  return (
    <>
      <label className="block">
        <span className={labelCls}>Mobile number</span>
        <PhoneInput defaultValue={phone} className={inputCls} />
      </label>
      <WorkTextsBox label={WORK_TEXTS_LABEL} finePrint={WORK_TEXTS_FINE_PRINT} consent={consent} warnIfOff={warnIfOff} />
    </>
  );
}

export const menuItemCls =
  "block w-full px-4 py-3 text-left text-[#ECECEC] hover:bg-white/10 focus:bg-white/10 focus:outline-none";
