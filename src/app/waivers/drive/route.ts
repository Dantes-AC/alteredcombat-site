import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { consentUrl, driveSetUp } from "@/lib/waiver/store/drive";
import { ownerOnly } from "@/lib/waiver/store/guard";

/** Starts the one-time Google sign-in. Google asks the owner, and the owner decides there. */
export async function GET(req: NextRequest) {
  await ownerOnly();
  if (!driveSetUp()) return new Response("Google Drive isn't set up yet.", { status: 404 });
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(consentUrl(`${req.nextUrl.origin}/waivers/drive/done`, state));
  res.cookies.set("waiver_drive", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/waivers/drive", maxAge: 600 });
  return res;
}
