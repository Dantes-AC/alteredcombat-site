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

/** Shown beside the optional text box. Twilio needs the consent to be clear and optional. */
export const SMS_CONSENT_TEXT =
  "Text me about my shifts and new events from Altered Combat. Message frequency varies. Message and data rates may apply. Reply STOP to stop, HELP for help. Optional.";
