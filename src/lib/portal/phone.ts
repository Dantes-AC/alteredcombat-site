/** Phone numbers are stored as +<country><number>. US numbers can be typed any common way. */
export function normalizePhone(raw: string): string | null {
  const t = raw.trim();
  const digits = t.replace(/\D/g, "");
  if (t.startsWith("+")) {
    if (digits.length < 8 || digits.length > 15) return null;
    return "+" + digits;
  }
  if (digits.length === 10) return "+1" + digits;
  if (digits.length === 11 && digits.startsWith("1")) return "+" + digits;
  return null;
}

export function showPhone(p: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(p);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : p;
}

/** Work-texts consent wording, shown beside the box crew tick themselves. Saved word for word with each yes or no. */
export const WORK_TEXTS_LABEL = "Work texts: Text me about my shifts and new events I can work as Altered Combat crew.";
export const WORK_TEXTS_FINE_PRINT =
  "I agree to receive recurring automated work texts from Altered Combat at the mobile number provided. Message frequency varies. Message and data rates may apply. Reply HELP for help or STOP to opt out. Consent is not required to work with us.";
export const WORK_TEXTS_WORDING = `${WORK_TEXTS_LABEL} ${WORK_TEXTS_FINE_PRINT} Links shown: Terms of Service (/terms-of-service), Privacy Policy (/privacy-policy).`;
