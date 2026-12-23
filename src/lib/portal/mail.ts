import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { db } from "./db";

export type Mail = { to: string; subject: string; text: string; ics?: { filename: string; content: string } };

export function mailConfigured(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

/** Preview helper: when on, the owner can see unsent mail in the admin view. Never set this in production. */
export function outboxEnabled(): boolean {
  if (process.env.VERCEL_ENV === "production") return false;
  return process.env.VERCEL_ENV === "preview" || process.env.PORTAL_MAIL_OUTBOX === "1";
}

let transport: Transporter | null = null;

function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PORT || 465),
      secure: (process.env.SMTP_PORT || "465") === "465",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transport;
}

const FOOTER = "\n\nAltered Combat staff portal\nThis is an automatic message. Reply to this email if you have questions.";

export async function sendMail(m: Mail): Promise<void> {
  const text = m.text + FOOTER;
  if (mailConfigured()) {
    await getTransport().sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: m.to,
      subject: m.subject,
      text,
      icalEvent: m.ics ? { filename: m.ics.filename, method: "PUBLISH", content: m.ics.content } : undefined,
    });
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
  }
}
