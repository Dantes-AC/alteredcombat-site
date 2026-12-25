import "server-only";
import { headers } from "next/headers";

export async function clientIp(): Promise<string> {
  const h = await headers();
  const fwd = h.get("x-forwarded-for") || "";
  return (fwd.split(",")[0] || h.get("x-real-ip") || "unknown").trim().slice(0, 64);
}

export async function userAgent(): Promise<string> {
  const h = await headers();
  return (h.get("user-agent") || "").slice(0, 200);
}

export async function siteUrl(): Promise<string> {
  if (process.env.PORTAL_BASE_URL) return process.env.PORTAL_BASE_URL.replace(/\/$/, "");
  // The live site never builds email links from request headers.
  if (process.env.VERCEL_ENV === "production") return "https://www.alteredcombat.com";
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "www.alteredcombat.com";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
