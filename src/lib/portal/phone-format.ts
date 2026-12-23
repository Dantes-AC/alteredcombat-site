/**
 * Formats a US mobile number as it's typed: (602) 555-0123.
 * A leading 1 or +1 is dropped. A number that starts with + and another country code is left as typed.
 * `deletedFormatting` is true when a backspace removed only a bracket, space, or dash, so the digit before it goes too.
 */
export function formatPhoneInput(raw: string, deletedFormatting = false): string {
  const t = raw.trimStart();
  if (t.startsWith("+") && !t.startsWith("+1")) return t.replace(/[^\d+ ()-]/g, "").slice(0, 20);
  let digits = t.replace(/\D/g, "");
  if (digits.length > 1 && digits.startsWith("1")) digits = digits.slice(1);
  if (deletedFormatting) digits = digits.slice(0, -1);
  digits = digits.slice(0, 10);
  if (digits.length === 0) return "";
  if (digits === "1") return "1";
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function digitCount(s: string): number {
  return s.replace(/\D/g, "").length;
}
