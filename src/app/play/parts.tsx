import type { ReactNode } from "react";
import { formatPhone } from "@/lib/line/phone";

export const inputCls =
  "scroll-mt-36 w-full rounded-lg border border-white/20 bg-[#0B0F14] px-3 py-3 text-base text-white placeholder:text-gray-500 focus:border-[#41C8F5] focus:outline-none focus:ring-1 focus:ring-[#41C8F5] aria-[invalid=true]:border-[#FF6B6B]";
export const labelCls = "mb-1 block text-sm font-medium text-[#ECECEC]";
export const primaryCls =
  "inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-[#41C8F5] px-5 py-3 text-lg font-bold text-[#0B0F14] hover:bg-[#6fd6f8] disabled:opacity-60";
export const ghostCls =
  "inline-flex min-h-12 w-full items-center justify-center rounded-lg border border-[#41C8F5]/70 px-5 py-3 text-lg font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10 disabled:opacity-60";
export const linkBtnCls = "min-h-11 text-left text-base text-[#41C8F5] underline underline-offset-2 hover:text-[#6fd6f8]";
export const cardCls = "rounded-xl border border-white/10 bg-[#1A2129] p-4 sm:p-5";
export const headingCls =
  "font-[family-name:var(--font-teko)] text-4xl font-semibold leading-none text-white focus:outline-none sm:text-5xl";

/** Dashed box for anything players won't see on the real page. */
export function PreviewNote({ children }: { children: ReactNode }) {
  return <div className="mb-5 rounded-lg border border-dashed border-white/30 px-3 py-2 text-sm text-gray-300">{children}</div>;
}

export function ErrorText({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return <p id={id} role="alert" className="mt-1 text-sm text-[#FF8A8A]">{children}</p>;
}

export function TextField({ id, label, value, onChange, error, ...rest }: {
  id: string; label: string; value: string; onChange: (value: string, e: React.ChangeEvent<HTMLInputElement>) => void; error?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "id" | "value" | "onChange">) {
  return (
    <div>
      <label htmlFor={id} className={labelCls}>{label}</label>
      <input id={id} className={inputCls} value={value} onChange={(e) => onChange(e.target.value, e)}
        aria-invalid={!!error} aria-describedby={`${id}-error`} {...rest} />
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </div>
  );
}

/** Mobile number box that formats as it's typed, and lets backspace step over the punctuation. */
export function PhoneField({ id, value, onChange, error, describedBy = "" }: {
  id: string; value: string; onChange: (value: string) => void; error?: string; describedBy?: string;
}) {
  const count = (s: string) => s.replace(/\D/g, "").length;
  return (
    <TextField id={id} name={id} label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="(555) 555-5555" required
      value={value} error={error} aria-describedby={`${id}-error ${describedBy}`.trim()}
      onChange={(next, e) => {
        const back = (e.nativeEvent as InputEvent).inputType === "deleteContentBackward";
        onChange(formatPhone(next, back && next.length < value.length && count(next) === count(value)));
      }} />
  );
}

export function CheckRow({ id, checked, onChange, children, error }: {
  id: string; checked: boolean; onChange: (checked: boolean) => void; children: ReactNode; error?: string;
}) {
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/15 bg-[#0B0F14] p-3">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
          aria-invalid={!!error} aria-describedby={`${id}-error`} className="mt-0.5 h-6 w-6 shrink-0 scroll-mt-36 accent-[#41C8F5]" />
        <span className="text-base leading-relaxed text-gray-100">{children}</span>
      </label>
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </div>
  );
}
