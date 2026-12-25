import { strToU8, Zip, ZipPassThrough } from "fflate";
import type { NextRequest } from "next/server";
import { waiverList } from "@/lib/waiver/store/csv";
import { ownerOnly } from "@/lib/waiver/store/guard";
import { pdfMaker } from "@/lib/waiver/store/pdf";
import { privateFile } from "@/lib/waiver/store/reply";
import { listEvents, searchWaivers } from "@/lib/waiver/store/store";
import { fileName, folderName, type Audience } from "@/lib/waiver/store/words";

/** A convention's worth of PDFs takes a while. */
export const maxDuration = 300;

/** Every waiver for one event in a zip, with the list. Sent as it's made, so a big event doesn't have to fit in memory or one reply. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await ownerOnly();
  const { id } = await params;
  const event = (await listEvents()).find((e) => e.id === id);
  if (!event) return new Response("Not found", { status: 404 });
  const audience: Audience = req.nextUrl.searchParams.get("for") === "organizer" ? "organizer" : "owner";
  const { list } = await searchWaivers({ eventId: event.id });
  const make = pdfMaker();
  let next = 0;
  let zip: Zip;
  const body = new ReadableStream<Uint8Array>({
    start(out) {
      zip = new Zip((err, chunk, final) => {
        if (err) return out.error(err);
        out.enqueue(chunk);
        if (final) out.close();
      });
      add(zip, "List of players.csv", strToU8(waiverList(list, audience, event.name)));
    },
    async pull() {
      const w = list[next++];
      if (w) add(zip, `Waivers/${fileName(w)}`, await make(w, audience));
      else zip.end();
    },
    cancel() {
      zip.terminate();
    },
  });
  return privateFile(body, "application/zip", `${folderName(event)}${audience === "organizer" ? " for organizer" : " private"}.zip`);
}

/** PDFs are already squeezed, so they go in as they are. */
function add(zip: Zip, name: string, data: Uint8Array) {
  const file = new ZipPassThrough(name);
  zip.add(file);
  file.push(data, true);
}
