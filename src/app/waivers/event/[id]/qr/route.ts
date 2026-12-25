import type { NextRequest } from "next/server";
import { ownerOnly } from "@/lib/waiver/store/guard";
import { eventLink, qrPng, qrSign } from "@/lib/waiver/store/qr";
import { privateFile } from "@/lib/waiver/store/reply";
import { listEvents } from "@/lib/waiver/store/store";
import { eventDays, folderName } from "@/lib/waiver/store/words";

/** The event's QR code: a picture to download, or a sign to print. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await ownerOnly();
  const { id } = await params;
  const event = (await listEvents()).find((e) => e.id === id);
  if (!event) return new Response("Not found", { status: 404 });
  const url = await eventLink(event);
  if (req.nextUrl.searchParams.get("as") === "sign")
    return privateFile(Buffer.from(await qrSign(event, eventDays(event), url)), "application/pdf", `${folderName(event)} QR code sign.pdf`, true);
  return privateFile(new Uint8Array(await qrPng(url)), "image/png", `${folderName(event)} QR code.png`);
}
