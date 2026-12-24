"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/lib/portal/db";
import { sha256, randomToken } from "@/lib/portal/crypto";
import { checkPassword, hashPassword, verifyPassword } from "@/lib/portal/password";
import {
  createSession, signOut, signOutEverywhere, currentUser, pendingMfaUser, markMfaPassed,
  checkTotp, newTotpSecret, sealSecret, requireUser, trustThisDevice, isTrustedDevice, forgetDevices, newRecoveryCodes,
} from "@/lib/portal/auth";
import { normalizePhone, WORK_TEXTS_WORDING } from "@/lib/portal/phone";
import { userAgent } from "@/lib/portal/request";
import { hit } from "@/lib/portal/rate";
import { audit } from "@/lib/portal/audit";
import { sendMail, sendTest } from "@/lib/portal/mail";
import { activeQuestions, readAnswers, saveAnswers } from "@/lib/portal/questions";
import { verifyChallenge } from "@/lib/portal/pow";
import { clientIp, siteUrl } from "@/lib/portal/request";

const FAIL = "Email or password is wrong.";
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

function str(fd: FormData, k: string, max = 200): string {
  return String(fd.get(k) ?? "").trim().slice(0, max);
}
function pw(fd: FormData, k: string): string {
  return String(fd.get(k) ?? "").slice(0, 256);
}
function back(path: string, msg: { error?: string; ok?: string }): never {
  const q = new URLSearchParams(msg as Record<string, string>).toString();
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type UserRow = {
  id: string; email: string; name: string; role: "none" | "staff" | "owner"; status: string; password_hash: string | null;
  failed_logins: number; locked_until: Date | null; totp_enabled: boolean; totp_secret_enc: string | null; recovery_codes: string[];
};

async function newToken(kind: "invite" | "verify" | "reset", email: string, hours: number, extra: { userId?: string; role?: string; senior?: boolean; by?: string } = {}) {
  const s = await db();
  const token = randomToken(32);
  await s`insert into portal_tokens (token_hash, kind, email, user_id, role, senior, created_by, expires_at)
          values (${sha256(token)}, ${kind}, ${email}, ${extra.userId ?? null}, ${extra.role ?? null}, ${extra.senior ?? false},
                  ${extra.by ?? null}, ${new Date(Date.now() + hours * 3600_000)})`;
  return token;
}

async function consumeToken(kind: string, token: string) {
  const s = await db();
  const [t] = await s<{ token_hash: string; email: string; user_id: string | null; role: string | null; senior: boolean }[]>`
    update portal_tokens set used_at = now()
    where token_hash = ${sha256(token)} and kind = ${kind} and used_at is null and expires_at > now()
    returning token_hash, email, user_id, role, senior`;
  return t ?? null;
}

/** Saves a yes or no to work texts with the wording shown, the page, and the time. Only a ticked box is a yes. */
async function logWorkTexts(userId: string, consented: boolean, phone: string, source: string) {
  const s = await db();
  await s`insert into portal_sms_consent_log (user_id, consented, phone, wording, source, ip, user_agent)
          values (${userId}, ${consented}, ${phone}, ${WORK_TEXTS_WORDING}, ${source}, ${await clientIp()}, ${await userAgent()})`;
}

// ---------- Sign in ----------
export async function loginAction(fd: FormData) {
  const email = str(fd, "email").toLowerCase();
  const password = pw(fd, "password");
  const ip = await clientIp();
  if (!(await hit(`login-ip:${ip}`, 30, 900))) back("/account/login", { error: "Too many tries. Wait 15 minutes and try again." });

  const s = await db();
  const [u] = await s<UserRow[]>`select * from portal_users where email = ${email}`;
  const locked = u?.locked_until && new Date(u.locked_until) > new Date();
  const ok = await verifyPassword(u?.password_hash ?? null, password);

  if (!u || !ok || locked) {
    if (u && !locked && !ok) {
      const fails = u.failed_logins + 1;
      if (fails >= MAX_FAILS) {
        await s`update portal_users set failed_logins = 0, locked_until = now() + make_interval(mins => ${LOCK_MINUTES}) where id = ${u.id}`;
        await audit(u.id, "login.locked");
      } else {
        await s`update portal_users set failed_logins = ${fails} where id = ${u.id}`;
      }
    }
    back("/account/login", { error: FAIL });
  }
  if (u.status === "declined" || u.status === "inactive") back("/account/login", { error: "This account is turned off. If that's a mistake, contact Altered Combat." });
  if (u.status === "unverified") back("/account/login", { error: "Confirm your email first. Check your inbox for the link we sent." });

  await s`update portal_users set failed_logins = 0, locked_until = null where id = ${u.id}`;
  // Two-step asks once per device, then remembers that device for 30 days.
  const needsCode = u.totp_enabled && !(await isTrustedDevice(u.id));
  await createSession(u, !needsCode);
  await audit(u.id, needsCode ? "login" : u.totp_enabled ? "login.remembered_device" : "login");
  redirect(needsCode ? "/account/two-step" : "/account");
}

export async function twoStepAction(fd: FormData) {
  const u = await pendingMfaUser();
  if (!u) redirect("/account/login");
  const code = str(fd, "code", 40);
  const s = await db();
  const [row] = await s<UserRow[]>`select * from portal_users where id = ${u.id}`;
  if (!(await hit(`mfa:${u.id}`, 8, 900))) back("/account/two-step", { error: "Too many tries. Wait 15 minutes and try again." });

  let ok = checkTotp(row.email, row.totp_secret_enc, code);
  if (!ok && code.length >= 8) {
    const h = sha256(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));
    if (row.recovery_codes.includes(h)) {
      await s`update portal_users set recovery_codes = array_remove(recovery_codes, ${h}) where id = ${u.id}`;
      await audit(u.id, "mfa.recovery_code_used");
      ok = true;
    }
  }
  if (!ok) back("/account/two-step", { error: "That code didn't work. Try the newest one in your app." });
  await markMfaPassed();
  if (fd.get("remember")) await trustThisDevice(u.id);
  await audit(u.id, "mfa.passed", { remembered: Boolean(fd.get("remember")) });
  redirect("/account");
}

export async function logoutAction() {
  const u = await currentUser();
  await signOut();
  if (u) await audit(u.id, "logout");
  redirect("/account/login?ok=" + encodeURIComponent("You're signed out."));
}

// ---------- Open sign-up ----------
export async function signUpAction(fd: FormData) {
  const done = "Check your email for a link to confirm your address. After that, we review new accounts.";
  if (str(fd, "website")) back("/account/sign-up", { ok: done }); // hidden trap field, bots fill it in

  const ip = await clientIp();
  if (!(await verifyChallenge(String(fd.get("pow") ?? ""), 4))) {
    back("/account/sign-up", { error: "The form expired or was sent too fast. Reload the page and try again." });
  }
  const s = await db();
  // An event's own sign-up link or QR code skips the per-connection limit, since a whole
  // convention can share one Wi-Fi address. The puzzle, trap field, and your approval still apply.
  const code = str(fd, "event", 40);
  const [viaEvent] = code
    ? await s<{ id: string; title: string }[]>`select id, title from portal_events
        where signup_code = ${code} and published_at is not null and ends_on >= (now() at time zone 'America/Phoenix')::date`
    : [];
  const form = viaEvent ? `/account/sign-up?event=${encodeURIComponent(code)}` : "/account/sign-up";

  const name = str(fd, "name", 80);
  const email = str(fd, "email", 160).toLowerCase();
  const password = pw(fd, "password");
  const phone = normalizePhone(str(fd, "phone", 30));
  const smsOk = fd.get("sms_consent") === "on";
  if (!name || !EMAIL_RE.test(email)) back(form, { error: "Enter your name and a valid email." });
  if (!phone) back(form, { error: "Enter a mobile number with area code, like 602-555-0123." });
  const bad = checkPassword(password);
  if (bad) back(form, { error: bad });
  const qs = await activeQuestions();
  const qa = readAnswers(fd, qs);
  if ("error" in qa) back(form, { error: qa.error! });
  // Counted after the form checks pass, so a typo doesn't use up a try.
  if (!viaEvent && !(await hit(`signup-ip:${ip}`, 3, 3600))) back(form, { error: "Too many sign-ups from this connection. Try again in an hour." });

  // No daily cap. A spike emails the owner once an hour instead of closing the form.
  const hour = new Date().toISOString().slice(0, 13);
  const [spike] = await s<{ count: number }[]>`
    insert into portal_rate (key, window_start, count) values (${"signup-hour:" + hour}, now(), 1)
    on conflict (key) do update set count = portal_rate.count + 1 returning count`;
  if (spike.count === 20) {
    await notifyOwners("Lots of staff sign-ups this hour", `20 people have asked for staff portal accounts in the last hour. If that's a convention crowd, all good: every one still waits for your approval. If not, someone may be sending fake sign-ups.\n\nReview them: ${await siteUrl()}/account/admin/people`);
  }

  const [existing] = await s<{ id: string }[]>`select id from portal_users where email = ${email}`;
  const base = await siteUrl();
  if (existing) {
    // Same message either way, so the form never reveals who has an account.
    await sendMail({ to: email, subject: "Someone tried to sign up with your email", text: `Someone tried to create a staff portal account with this email. You already have one.\n\nSign in: ${base}/account/login\nForgot your password? ${base}/account/forgot\n\nIf this wasn't you, you can ignore this email.` });
    back(form, { ok: done });
  }
  const hashPw = await hashPassword(password);
  const [u] = await s<{ id: string }[]>`
    insert into portal_users (email, name, phone, sms_consent, sms_consent_at, signup_event_id, password_hash, role, status)
    values (${email}, ${name}, ${phone}, ${smsOk}, ${smsOk ? new Date() : null}, ${viaEvent?.id ?? null}, ${hashPw}, 'none', 'unverified')
    returning id`;
  const token = await newToken("verify", email, 24, { userId: u.id });
  await sendMail({ to: email, subject: "Confirm your email for the Altered Combat staff portal", text: `Hi ${name},\n\nConfirm your email to finish signing up:\n${base}/account/verify?token=${token}\n\nThis link works for 24 hours. After you confirm, your account is reviewed, and you'll get an email when you're in.` });
  if (smsOk) await logWorkTexts(u.id, true, phone, "sign-up");
  if ("answers" in qa) await saveAnswers(u.id, qa.answers!);
  await audit(u.id, "signup", { ip, event: viaEvent?.title ?? null, work_texts: smsOk });
  back(form, { ok: done });
}

export async function verifyEmailAction(fd: FormData) {
  const token = str(fd, "token", 100);
  const t = await consumeToken("verify", token);
  if (!t || !t.user_id) back("/account/login", { error: "That link has expired or was already used. Sign in, or sign up again." });
  const s = await db();
  const [u] = await s<{ id: string; name: string; email: string }[]>`
    update portal_users set status = 'pending', email_verified_at = now(), updated_at = now()
    where id = ${t.user_id} and status = 'unverified' returning id, name, email`;
  if (u) {
    await audit(u.id, "signup.verified");
    await notifyOwners("New staff sign-up waiting", `${u.name} (${u.email}) confirmed their email and is waiting for you.\n\nApprove or decline: ${await siteUrl()}/account/admin/people`);
  }
  back("/account/login", { ok: "Email confirmed. We'll review your account, and you'll get an email when you're in." });
}

async function notifyOwners(subject: string, text: string) {
  const s = await db();
  const owners = await s<{ email: string }[]>`select email from portal_users where role = 'owner' and status = 'active'`;
  for (const o of owners) await sendMail({ to: o.email, subject, text }).catch((e) => console.error(e));
}

// ---------- Invites ----------
export async function acceptInviteAction(fd: FormData) {
  const token = str(fd, "token", 100);
  const name = str(fd, "name", 80);
  const phone = normalizePhone(str(fd, "phone", 30));
  const smsOk = fd.get("sms_consent") === "on";
  const password = pw(fd, "password");
  const here = `/account/invite?token=${encodeURIComponent(token)}`;
  if (!name) back(here, { error: "Enter your name." });
  if (!phone) back(here, { error: "Enter a mobile number with area code, like 602-555-0123." });
  const bad = checkPassword(password);
  if (bad) back(here, { error: bad });
  if (password !== pw(fd, "password2")) back(here, { error: "The two passwords don't match." });
  const qs = await activeQuestions();
  const qa = readAnswers(fd, qs);
  if ("error" in qa) back(here, { error: qa.error! });

  const t = await consumeToken("invite", token);
  if (!t) back("/account/login", { error: "That invite has expired or was already used. Ask Altered Combat for a new one." });
  const s = await db();
  const hashPw = await hashPassword(password);
  const role = t.role === "owner" ? "staff" : t.role || "staff";
  const [u] = await s<{ id: string; role: "staff" | "owner" | "none" }[]>`
    insert into portal_users (email, name, phone, sms_consent, sms_consent_at, password_hash, role, status, senior, email_verified_at)
    values (${t.email}, ${name}, ${phone}, ${smsOk}, ${smsOk ? new Date() : null}, ${hashPw}, ${role}, 'active', ${t.senior}, now())
    on conflict (email) do update set name = excluded.name, phone = excluded.phone, password_hash = excluded.password_hash,
      sms_consent = excluded.sms_consent, sms_consent_at = excluded.sms_consent_at,
      role = case when portal_users.role = 'owner' then 'owner' else excluded.role end,
      status = 'active', senior = excluded.senior, email_verified_at = now(), updated_at = now()
    returning id, role`;
  await signOutEverywhere(u.id);
  await createSession(u, true);
  if (smsOk) await logWorkTexts(u.id, true, phone, "invite setup");
  if ("answers" in qa) await saveAnswers(u.id, qa.answers!);
  await audit(u.id, "invite.accepted", { work_texts: smsOk });
  redirect("/account?ok=" + encodeURIComponent("Welcome aboard. Your account is set up."));
}

// ---------- Password reset ----------
export async function forgotAction(fd: FormData) {
  const email = str(fd, "email", 160).toLowerCase();
  const msg = "If that email has an account, we sent a link to reset the password. It works for 30 minutes.";
  const ip = await clientIp();
  if (!(await hit(`forgot-ip:${ip}`, 10, 3600)) || !(await hit(`forgot-email:${email}`, 3, 3600))) back("/account/forgot", { ok: msg });
  const s = await db();
  const [u] = await s<{ id: string; name: string; status: string }[]>`select id, name, status from portal_users where email = ${email}`;
  if (u && (u.status === "active" || u.status === "pending")) {
    const token = await newToken("reset", email, 0.5, { userId: u.id });
    await sendMail({ to: email, subject: "Reset your Altered Combat staff portal password", text: `Hi ${u.name},\n\nReset your password here:\n${await siteUrl()}/account/reset?token=${token}\n\nThis link works for 30 minutes. If you didn't ask for this, ignore this email.` });
    await audit(u.id, "password.reset_requested");
  }
  back("/account/forgot", { ok: msg });
}

export async function resetAction(fd: FormData) {
  const token = str(fd, "token", 100);
  const password = pw(fd, "password");
  const here = `/account/reset?token=${encodeURIComponent(token)}`;
  const s = await db();
  const [peek] = await s<{ user_id: string }[]>`select user_id from portal_tokens where token_hash = ${sha256(token)} and kind = 'reset' and used_at is null and expires_at > now()`;
  if (!peek) back("/account/forgot", { error: "That link has expired or was already used. Ask for a new one." });
  const [ux] = await s<{ totp_enabled: boolean }[]>`select totp_enabled from portal_users where id = ${peek.user_id}`;
  const bad = checkPassword(password, ux?.totp_enabled);
  if (bad) back(here, { error: bad });
  if (password !== pw(fd, "password2")) back(here, { error: "The two passwords don't match." });
  const t = await consumeToken("reset", token);
  if (!t || !t.user_id) back("/account/forgot", { error: "That link has expired or was already used. Ask for a new one." });
  const [u] = await s<{ id: string; email: string; name: string }[]>`
    update portal_users set password_hash = ${await hashPassword(password)}, failed_logins = 0, locked_until = null, updated_at = now()
    where id = ${t.user_id} returning id, email, name`;
  await s`update portal_tokens set used_at = now() where user_id = ${u.id} and kind = 'reset' and used_at is null`;
  await signOutEverywhere(u.id);
  await forgetDevices(u.id);
  await sendMail({ to: u.email, subject: "Your staff portal password was changed", text: `Hi ${u.name},\n\nYour password was just changed and you were signed out everywhere. If this wasn't you, contact Altered Combat right away.` });
  await audit(u.id, "password.reset");
  back("/account/login", { ok: "Password changed. Sign in with your new password." });
}

// ---------- Security settings ----------
export async function changePasswordAction(fd: FormData) {
  const me = await requireUser("any").catch(() => null);
  if (!me) redirect("/account/login");
  const s = await db();
  const [row] = await s<UserRow[]>`select * from portal_users where id = ${me.id}`;
  if (!(await verifyPassword(row.password_hash, pw(fd, "current")))) back("/account/security", { error: "Your current password is wrong." });
  const next = pw(fd, "password");
  const bad = checkPassword(next, row.totp_enabled);
  if (bad) back("/account/security", { error: bad });
  if (next !== pw(fd, "password2")) back("/account/security", { error: "The two new passwords don't match." });
  await s`update portal_users set password_hash = ${await hashPassword(next)}, updated_at = now() where id = ${me.id}`;
  await signOutEverywhere(me.id, true);
  await forgetDevices(me.id);
  await audit(me.id, "password.changed");
  back("/account/security", { ok: "Password changed. Your other devices were signed out." });
}

export async function startTotpAction() {
  const me = await currentUser();
  if (!me) redirect("/account/login");
  const s = await db();
  await s`update portal_users set totp_secret_enc = ${sealSecret(newTotpSecret())} where id = ${me.id} and totp_enabled = false`;
  redirect("/account/security?setup=1&step=scan");
}

export async function confirmTotpAction(fd: FormData) {
  const me = await currentUser();
  if (!me) redirect("/account/login");
  const s = await db();
  const [row] = await s<UserRow[]>`select * from portal_users where id = ${me.id}`;
  if (!checkTotp(row.email, row.totp_secret_enc, str(fd, "code", 20))) back("/account/security?setup=1&step=scan", { error: "That code didn't match. Check the time on your phone and try the newest code." });
  const codes = newRecoveryCodes();
  await s`update portal_users set totp_enabled = true, recovery_codes = ${codes.map(sha256)}, updated_at = now() where id = ${me.id}`;
  await markMfaPassed();
  await signOutEverywhere(me.id, true);
  await forgetDevices(me.id);
  await trustThisDevice(me.id);
  await audit(me.id, "mfa.enabled");
  (await cookies()).set("ac_codes", codes.join(","), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/account/security", maxAge: 300 });
  redirect("/account/security?step=codes");
}

/** Makes a fresh set of recovery codes. The old ones stop working. Needs the password and a current app code. */
export async function newRecoveryCodesAction(fd: FormData) {
  const me = await currentUser();
  if (!me) redirect("/account/login");
  const s = await db();
  const [row] = await s<UserRow[]>`select * from portal_users where id = ${me.id}`;
  if (!row.totp_enabled) back("/account/security", { error: "Two-step sign-in is off, so there are no recovery codes to replace." });
  if (!(await hit(`codes:${me.id}`, 5, 900))) back("/account/security", { error: "Too many tries. Wait 15 minutes and try again." });
  if (!(await verifyPassword(row.password_hash, pw(fd, "current")))) back("/account/security", { error: "Your password or the app code didn't work." });
  if (!checkTotp(row.email, row.totp_secret_enc, str(fd, "code", 20))) back("/account/security", { error: "Your password or the app code didn't work." });
  const codes = newRecoveryCodes();
  await s`update portal_users set recovery_codes = ${codes.map(sha256)}, updated_at = now() where id = ${me.id}`;
  await audit(me.id, "mfa.recovery_codes_replaced");
  await sendMail({ to: row.email, subject: "New recovery codes for your staff portal account", text: `Hi ${row.name},\n\nA new set of two-step recovery codes was just made for your account, and the old ones no longer work. If this wasn't you, change your password right away.` }).catch(console.error);
  (await cookies()).set("ac_codes", codes.join(","), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/account/security", maxAge: 300 });
  redirect("/account/security?step=codes");
}

export async function disableTotpAction(fd: FormData) {
  const me = await currentUser();
  if (!me) redirect("/account/login");
  if (me.role === "owner") back("/account/security", { error: "The owner account always keeps two-step sign-in on." });
  const s = await db();
  const [row] = await s<UserRow[]>`select * from portal_users where id = ${me.id}`;
  if (!(await verifyPassword(row.password_hash, pw(fd, "current")))) back("/account/security", { error: "Your current password is wrong." });
  await s`update portal_users set totp_enabled = false, totp_secret_enc = null, recovery_codes = '{}' where id = ${me.id}`;
  await forgetDevices(me.id);
  await audit(me.id, "mfa.disabled");
  back("/account/security", { ok: "Two-step sign-in is off." });
}

export async function updateProfileAction(fd: FormData) {
  const me = await currentUser();
  if (!me) redirect("/account/login");
  const phone = normalizePhone(str(fd, "phone", 30));
  if (!phone) back("/account/security", { error: "Enter a mobile number with area code, like 602-555-0123." });
  const s = await db();
  const smsOk = fd.get("sms_consent") === "on";
  await s`update portal_users set name = ${str(fd, "name", 80) || me.name}, phone = ${phone},
            sms_consent_at = case when sms_consent = ${smsOk} then sms_consent_at when ${smsOk} then now() else null end,
            sms_consent = ${smsOk}, updated_at = now()
          where id = ${me.id}`;
  // A change either way is saved, and a phone change while ticked is saved as a fresh yes for the new number.
  if (smsOk !== me.sms_consent || (smsOk && phone !== me.phone)) await logWorkTexts(me.id, smsOk, phone, "profile");
  await audit(me.id, "profile.updated", { work_texts: smsOk });
  back("/account/security", { ok: "Profile saved." });
}

// ---------- First-time owner setup ----------
export async function setupOwnerAction(fd: FormData) {
  const expected = process.env.SETUP_TOKEN;
  const preview = process.env.VERCEL_ENV === "preview";
  if (!expected && !preview) redirect("/account/login");
  const ownerEmail = (process.env.OWNER_EMAIL || str(fd, "email", 160)).toLowerCase();
  if (!EMAIL_RE.test(ownerEmail)) back("/account/setup", { error: "Enter a valid email." });
  const ip = await clientIp();
  if (!(await hit(`setup-ip:${ip}`, 5, 3600))) back("/account/setup", { error: "Too many tries. Wait an hour." });
  if (expected && sha256(str(fd, "setup", 200)) !== sha256(expected)) back("/account/setup", { error: "That setup code is wrong." });
  const s = await db();
  const [owner] = await s`select 1 from portal_users where role = 'owner'`;
  if (owner) redirect("/account/login");
  const name = str(fd, "name", 80) || "Owner";
  const password = pw(fd, "password");
  const bad = checkPassword(password);
  if (bad) back("/account/setup", { error: bad });
  if (password !== pw(fd, "password2")) back("/account/setup", { error: "The two passwords don't match." });
  const [u] = await s<{ id: string; role: "owner" }[]>`
    insert into portal_users (email, name, password_hash, role, status, email_verified_at)
    values (${ownerEmail}, ${name}, ${await hashPassword(password)}, 'owner', 'active', now())
    on conflict (email) do update set role = 'owner', status = 'active', password_hash = excluded.password_hash, name = excluded.name
    returning id, role`;
  await createSession(u, true);
  await audit(u.id, "owner.setup");
  redirect("/account/security?setup=1");
}

/** Owner-only: sends one test email to the owner's own address. At most 3 an hour. */
export async function sendTestEmailAction() {
  const me = await requireUser("owner");
  if (!(await hit(`mail-test:${me.id}`, 3, 3600))) redirect(`/account/security?${new URLSearchParams({ error: "You've sent 3 test emails this hour. Try again later." })}#email-test`);
  const r = await sendTest(me.email);
  await audit(me.id, "mail.test", { ok: r.ok });
  redirect(`/account/security?${new URLSearchParams(r.ok ? { ok: r.message } : { error: r.message })}#email-test`);
}

/** Crew answer the owner's questions from the dashboard or Account info. */
export async function saveMyAnswersAction(fd: FormData) {
  const me = await requireUser("any");
  const to = str(fd, "return", 40) === "/account" ? "/account" : "/account/security";
  const qs = await activeQuestions();
  const qa = readAnswers(fd, qs, { requireAll: to === "/account/security" });
  if ("error" in qa) back(to, { error: qa.error! });
  await saveAnswers(me.id, qa.answers!);
  await audit(me.id, "answers.saved", { count: qa.answers!.length });
  back(to, { ok: "Thanks, your answers are saved." });
}
