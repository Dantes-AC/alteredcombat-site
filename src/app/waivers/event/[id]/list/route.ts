import type { NextRequest } from "next/server";
import { waiverList } from "@/lib/waiver/store/csv";
import { ownerOnly } from "@/lib/waiver/store/guard";
import { privateFile } from "@/lib/waiver/store/reply";
import { listEvents, searchWaivers } from "@/lib/waiver/store/store";
import { folderName } from "@/lib/waiver/store/words";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await ownerOnly();
  const { id } = await params;
  const event = (await listEvents()).find((e) => e.id === id);
  if (!event) return new Response("Not found", { status: 404 });
  const limited = req.nextUrl.searchParams.get("for") === "organizer";
  const { list } = await searchWaivers({ eventId: event.id });
  return privateFile(waiverList(list, limited ? "organizer" : "owner", event.name), "text/csv; charset=utf-8", `${folderName(event)}${limited ? " for organizer" : " private"}.csv`);
}
