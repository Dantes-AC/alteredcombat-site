import "server-only";
import { db } from "./db";

export type Mail = { to: string; subject: string; text: string; ics?: { filename: string; content: string } };

/** Site email goes through Resend once RESEND_API_KEY and MAIL_FROM are set in Vercel. */
export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
}

/** Preview helper: when on, the owner can see unsent mail in the admin view. Never set this in production. */
export function outboxEnabled(): boolean {
  if (process.env.VERCEL_ENV === "production") return false;
  return process.env.VERCEL_ENV === "preview" || process.env.PORTAL_MAIL_OUTBOX === "1";
}

const FOOTER = "\n\nAltered Combat staff portal\nThis is an automatic message. Reply to this email if you have questions.";

async function sendWithResend(m: Mail, text: string): Promise<string> {
  const body: Record<string, unknown> = {
    from: process.env.MAIL_FROM,
    to: [m.to],
    subject: m.subject,
    text,
  };
  if (process.env.MAIL_REPLY_TO) body.reply_to = process.env.MAIL_REPLY_TO;
  if (m.ics) {
    body.attachments = [{ filename: m.ics.filename, content: Buffer.from(m.ics.content).toString("base64"), content_type: "text/calendar" }];
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    console.error(`[portal mail] Resend refused "${m.subject}" (${res.status}): ${detail}`);
    throw new Error(`Resend refused the email (${res.status}): ${detail}`);
  }
  const ok = (await res.json().catch(() => ({}))) as { id?: string };
  console.log(`[portal mail] Resend accepted "${m.subject}" id=${ok.id ?? "?"}`);
  return ok.id ?? "";
}

export async function sendMail(m: Mail): Promise<void> {
  const text = m.text + FOOTER;
  if (mailConfigured()) {
    await sendWithResend(m, text);
    return;
  }
  if (outboxEnabled()) {
    const s = await db();
    await s`insert into portal_outbox (to_email, subject, body) values (${m.to}, ${m.subject}, ${text})`;
    return;
  }
  console.warn(`[portal mail] not sent, email is not set up: "${m.subject}"`);
}

export async function sendMany(list: Mail[]): Promise<void> {
  for (const m of list) {
    try {
      await sendMail(m);
    } catch (e) {
      console.error("[portal mail] failed", m.subject, e);
    }
    // Resend allows a few requests a second; a short gap keeps big announcements under it.
    if (mailConfigured() && list.length > 1) await new Promise((r) => setTimeout(r, 250));
  }
}

/** Owner-only check that site email works: one message to the signed-in owner's own address. */
export async function sendTest(to: string): Promise<{ ok: boolean; message: string }> {
  if (!mailConfigured()) return { ok: false, message: "Email isn't set up on this site yet, so nothing was sent." };
  try {
    const id = await sendWithResend({ to, subject: "Altered Combat staff portal: test email", text: "This is a test from the Altered Combat staff portal. If you can read this, site email works." }, "This is a test from the Altered Combat staff portal. If you can read this, site email works." + FOOTER);
    return { ok: true, message: `Test email sent to your account address. Resend accepted it${id ? ` (message ${id.slice(0, 8)})` : ""}. It can take a minute to arrive.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Resend refused the email." };
  }
}
