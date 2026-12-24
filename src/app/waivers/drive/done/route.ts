import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { driveSetUp, finishConsent } from "@/lib/waiver/store/drive";
import { ownerOnly } from "@/lib/waiver/store/guard";

export async function GET(req: NextRequest) {
  await ownerOnly();
  const q = req.nextUrl.searchParams;
  const [sent, kept] = [q.get("state") ?? "", req.cookies.get("waiver_drive")?.value ?? ""].map((v) => Buffer.from(v));
  const code = q.get("code");
  // The answer has to match the sign-in this same browser started.
  if (!driveSetUp() || !code || sent.length === 0 || sent.length !== kept.length || !timingSafeEqual(sent, kept))
    return new Response("Google Drive wasn't connected. Go back to the signed waivers page and try again.", { status: 400 });
  await finishConsent(code, `${req.nextUrl.origin}/waivers/drive/done`);
  const res = NextResponse.redirect(`${req.nextUrl.origin}/waivers`);
  res.cookies.delete({ name: "waiver_drive", path: "/waivers/drive" });
  return res;
}
