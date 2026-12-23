/** Formats a US mobile number as it's typed: (602) 555-0123. A leading 1 or +1 is dropped. */
export function formatPhone(raw: string, deletedFormatting = false): string {
  let digits = raw.replace(/\D/g, "").replace(/^1/, "");
  // A backspace that only removed a bracket, space, or dash also removes the digit before it.
  if (deletedFormatting) digits = digits.slice(0, -1);
  digits = digits.slice(0, 10);
  if (digits.length === 0) return "";
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/** +1XXXXXXXXXX, or null when it isn't a possible US number (area code and exchange both start 2 to 9). */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "").replace(/^1/, "");
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? `+1${digits}` : null;
}
