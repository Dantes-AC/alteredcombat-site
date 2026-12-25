import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { TOTP, Secret } from "otpauth";
import { db } from "./db";
import { randomToken, sha256, hmac, encrypt, decrypt } from "./crypto";
import { clientIp, userAgent } from "./request";

export type Role = "none" | "staff" | "owner";
export type Status = "unverified" | "pending" | "active" | "inactive" | "declined";

export type User = {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: Role;
  status: Status;
  senior: boolean;
  totp_enabled: boolean;
  sms_consent: boolean;
};

const STAFF_DAYS = 30;
const OWNER_HOURS = 12;

export function cookieName(): string {
  return process.env.NODE_ENV === "production" ? "__Host-ac_session" : "ac_session";
}

export async function createSession(user: { id: string; role: Role }, mfaPassed: boolean) {
  const s = await db();
  const token = randomToken(32);
  const ms = user.role === "owner" ? OWNER_HOURS * 3600_000 : STAFF_DAYS * 86400_000;
  const expires = new Date(Date.now() + ms);
  await s`insert into portal_sessions (id_hash, user_id, mfa_passed, expires_at, ip, user_agent)
          values (${sha256(token)}, ${user.id}, ${mfaPassed}, ${expires}, ${await clientIp()}, ${await userAgent()})`;
  await s`delete from portal_sessions where expires_at < now()`;
  (await cookies()).set(cookieName(), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

async function sessionRow() {
  const token = (await cookies()).get(cookieName())?.value;
  if (!token) return null;
  const s = await db();
  const [row] = await s<(User & { mfa_passed: boolean; id_hash: string })[]>`
    select u.id, u.email, u.name, u.phone, u.role, u.status, u.senior, u.totp_enabled, u.sms_consent, ss.mfa_passed, ss.id_hash
    from portal_sessions ss join portal_users u on u.id = ss.user_id
    where ss.id_hash = ${sha256(token)} and ss.expires_at > now()`;
  return row ?? null;
}

/** The signed-in user, or null. Two-step sign-in must be finished when it is on. */
export const currentUser = cache(async (): Promise<User | null> => {
  const row = await sessionRow();
  if (!row) return null;
  if (row.totp_enabled && !row.mfa_passed) return null;
  return row;
});

export const pendingMfaUser = cache(async () => {
  const row = await sessionRow();
  if (!row || !row.totp_enabled || row.mfa_passed) return null;
  return row;
});

export async function markMfaPassed() {
  const token = (await cookies()).get(cookieName())?.value;
  if (!token) return;
  const s = await db();
  await s`update portal_sessions set mfa_passed = true where id_hash = ${sha256(token)}`;
}

export async function signOut() {
  const token = (await cookies()).get(cookieName())?.value;
  if (token) {
    const s = await db();
    await s`delete from portal_sessions where id_hash = ${sha256(token)}`;
  }
  (await cookies()).delete(cookieName());
}

export async function signOutEverywhere(userId: string, exceptCurrent = false) {
  const s = await db();
  const token = (await cookies()).get(cookieName())?.value;
  if (exceptCurrent && token) await s`delete from portal_sessions where user_id = ${userId} and id_hash <> ${sha256(token)}`;
  else await s`delete from portal_sessions where user_id = ${userId}`;
}

/** Page guard. Staff pages need an active account with a role; owner pages need the owner. */
export async function requireUser(level: "any" | "staff" | "owner" = "any"): Promise<User> {
  const u = await currentUser();
  if (!u) {
    if (await pendingMfaUser()) redirect("/account/two-step");
    redirect("/account/login");
  }
  if (level === "any") return u;
  if (u.status !== "active") redirect("/account");
  if (level === "owner" && u.role !== "owner") redirect("/account");
  if (level === "staff" && u.role !== "staff" && u.role !== "owner") redirect("/account");
  if (u.role === "owner" && !u.totp_enabled) redirect("/account/security?setup=1");
  return u;
}

// Two-step sign-in (TOTP)
export function newTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

export function totpFor(email: string, base32: string) {
  return new TOTP({ issuer: "Altered Combat", label: email, algorithm: "SHA1", digits: 6, period: 30, secret: Secret.fromBase32(base32) });
}

export function checkTotp(email: string, encSecret: string | null, code: string): boolean {
  if (!encSecret) return false;
  const totp = totpFor(email, decrypt(encSecret));
  return totp.validate({ token: code.replace(/\s/g, ""), window: 1 }) !== null;
}

/**
 * Checks an app code and uses it up: the same code, or an older one, can't be used again.
 * Pass a secret to check against it instead of the saved one (while setting up).
 */
export async function spendTotp(userId: string, email: string, encSecret: string | null, code: string): Promise<boolean> {
  if (!encSecret) return false;
  const totp = totpFor(email, decrypt(encSecret));
  const delta = totp.validate({ token: code.replace(/\s/g, ""), window: 1 });
  if (delta === null) return false;
  const step = Math.floor(Date.now() / 1000 / 30) + delta;
  const s = await db();
  const done = await s`update portal_users set totp_last_step = ${step}
    where id = ${userId} and (totp_last_step is null or totp_last_step < ${step}) returning id`;
  return done.length > 0;
}

/** How a recovery code is stored: keyed with the site secret, so a database copy alone can't test guesses. */
export function recoveryHash(code: string): string {
  return hmac("recovery|" + code.toUpperCase().replace(/[^A-Z0-9]/g, ""));
}

/** Uses up one recovery code, if it's one of theirs. Safe when two tries arrive at once. */
export async function spendRecoveryCode(userId: string, code: string): Promise<boolean> {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length < 8) return false;
  const s = await db();
  for (const h of [recoveryHash(clean), sha256(clean)]) {
    const done = await s`update portal_users set recovery_codes = array_remove(recovery_codes, ${h})
      where id = ${userId} and ${h} = any(recovery_codes) returning id`;
    if (done.length) return true;
  }
  return false;
}

export function sealSecret(base32: string): string {
  return encrypt(base32);
}

// Remembered devices: two-step sign-in asks once per device, then trusts it for 30 days.
const DEVICE_DAYS = 30;

function deviceCookieName(): string {
  return process.env.NODE_ENV === "production" ? "__Host-ac_device" : "ac_device";
}

export async function trustThisDevice(userId: string) {
  const s = await db();
  const token = randomToken(32);
  const expires = new Date(Date.now() + DEVICE_DAYS * 86400_000);
  await s`insert into portal_trusted_devices (token_hash, user_id, expires_at, user_agent)
          values (${sha256(token)}, ${userId}, ${expires}, ${await userAgent()})`;
  await s`delete from portal_trusted_devices where expires_at < now()`;
  (await cookies()).set(deviceCookieName(), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function isTrustedDevice(userId: string): Promise<boolean> {
  const token = (await cookies()).get(deviceCookieName())?.value;
  if (!token) return false;
  const s = await db();
  const [row] = await s`select 1 from portal_trusted_devices
                        where token_hash = ${sha256(token)} and user_id = ${userId} and expires_at > now()`;
  return Boolean(row);
}

/** Forget every remembered device, so the next sign-in asks for a code again. */
export async function forgetDevices(userId: string) {
  const s = await db();
  await s`delete from portal_trusted_devices where user_id = ${userId}`;
}

/** Eight recovery codes, each 10 letters and digits (no 0, O, 1, or I, so they're easy to read). */
export function newRecoveryCodes(): string[] {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 8 }, () => {
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    return Array.from(bytes, (b) => abc[b % abc.length]).join("");
  });
}
