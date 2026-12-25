import type { NextRequest } from "next/server";
import { ownerOnly } from "@/lib/waiver/store/guard";
import { waiverPdf } from "@/lib/waiver/store/pdf";
import { privateFile } from "@/lib/waiver/store/reply";
import { getWaivers } from "@/lib/waiver/store/store";
import { emailFileName, fileName } from "@/lib/waiver/store/words";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await ownerOnly();
  const [w] = await getWaivers([(await params).id]);
  if (!w) return new Response("Not found", { status: 404 });
  // The player's emailed copy, exactly as it was attached, or the owner's own.
  const emailed = req.nextUrl.searchParams.get("for") === "player";
  const pdf = await waiverPdf(w, emailed ? "player" : "owner");
  return privateFile(Buffer.from(pdf), "application/pdf", emailed ? emailFileName(w) : fileName(w), true);
}
