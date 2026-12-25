import { Download, Printer, Search } from "lucide-react";
import { backupReady } from "@/lib/waiver/store/backup";
import { storeReady } from "@/lib/waiver/store/db";
import { driveConnected, driveFolders, driveSetUp } from "@/lib/waiver/store/drive";
import { ownerOnly } from "@/lib/waiver/store/guard";
import { eventLink, qrPath } from "@/lib/waiver/store/qr";
import { listEvents, searchWaivers, type Listed, type WaiverEvent } from "@/lib/waiver/store/store";
import { eventDays, fullName, phone, recordNumber, shortWhen } from "@/lib/waiver/store/words";
import { versionLine } from "@/lib/waiver/wording";
import { cardCls, headingCls, inputCls, labelCls, PreviewNote } from "../play/parts";
import { addEventAction, catchUpAction, startOverAction } from "./actions";
import { ActionButton, AddEvent } from "./buttons";

const SHOWN = 100;
const linkCls = "text-[#41C8F5] underline underline-offset-2 hover:text-[#6fd6f8]";
const downCls = "inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#41C8F5]/70 px-4 py-2 font-semibold text-[#41C8F5] hover:bg-[#41C8F5]/10";

/** The owner's page: pick an event, find a person, and download one waiver or all of them. */
export default async function WaiversPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await ownerOnly();
  if (!storeReady()) return <h1 className={headingCls}>This preview has no waiver database.</h1>;
  const params = await searchParams;
  const one = (k: string) => { const v = params[k]; return (Array.isArray(v) ? v[0] : v) ?? ""; };
  const events = await listEvents();
  const event = events.find((e) => e.id === one("event"));
  const q = one("q").slice(0, 80);
  const [{ total, list }, drive, folders] = await Promise.all([searchWaivers({ eventId: event?.id, q, limit: SHOWN }), driveConnected(), driveFolders()]);
  const folder = event && folders.get(event.id);

  return (
    <>
      <PreviewNote>
        Preview: made-up people only. <a className={linkCls} href={event ? `/play?e=${event.code}` : "/play"}>Sign a waiver</a> to see it land here.
        This page will sit behind your owner login before anything goes live.
      </PreviewNote>
      <h1 className={headingCls}>Signed waivers</h1>

      <form className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="event" className={labelCls}>Event</label>
          <select id="event" name="event" defaultValue={event?.id ?? ""} className={inputCls}>
            <option value="">All events</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.name}, {eventDays(e)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="q" className={labelCls}>Name, handle, or mobile number</label>
          <input id="q" name="q" defaultValue={q} autoComplete="off" className={inputCls} />
        </div>
        <button className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#41C8F5] px-6 font-bold text-[#0B0F14] hover:bg-[#6fd6f8]">
          <Search aria-hidden className="h-5 w-5" /> Find
        </button>
      </form>

      {event && (
        <section className={`mt-6 space-y-4 ${cardCls}`}>
          <div>
            <h2 className="text-lg font-semibold text-white">{event.name}</h2>
            <p className="text-sm text-gray-300">Everyone who signed there, plus everyone checked in there with a waiver already on record.</p>
          </div>
          <Downloads title="For you" note="Everything, with birth dates, mobile numbers, and emails." eventId={event.id} who="owner" />
          <Downloads title="For the organizer" note="No birth dates, ages, mobile numbers, or emails. Each waiver says where something was left out." eventId={event.id} who="organizer" />
          {folder && <a className={linkCls} href={`https://drive.google.com/drive/folders/${folder}`} target="_blank" rel="noreferrer">Open this event&apos;s private Google Drive folder</a>}
          <EventCode event={event} url={await eventLink(event)} />
        </section>
      )}

      <h2 className="mt-8 text-lg font-semibold text-white">
        {total === 0 ? "No waivers found" : `${total.toLocaleString("en-US")} ${total === 1 ? "waiver" : "waivers"}`}{total > SHOWN && `, newest ${SHOWN} shown`}
      </h2>
      <ul className="mt-3 space-y-3">{list.map((w) => <Row key={w.id} w={w} />)}</ul>

      <section className={`mt-10 space-y-3 ${cardCls}`}>
        <h2 className="text-lg font-semibold text-white">Extra copies</h2>
        <ul className="space-y-1 text-[#ECECEC]">
          <li><strong className="text-white">Backup in Vercel:</strong> {backupReady() ? "on" : "not connected yet"}</li>
          <li>
            <strong className="text-white">Google Drive:</strong>{" "}
            {/* A plain link, since it leaves the site for Google's sign-in. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            {drive ? "on" : driveSetUp() ? <a className={linkCls} href="/waivers/drive">Connect Google Drive</a> : "not connected yet"}
          </li>
        </ul>
        <ActionButton action={catchUpAction} label="Make any missing copies" busy="Making copies" />
      </section>

      <section className={`mt-4 space-y-3 ${cardCls}`}>
        <h2 className="text-lg font-semibold text-white">Add an event</h2>
        <AddEvent action={addEventAction} />
      </section>

      <div className="mt-6 rounded-lg border border-dashed border-white/30 px-3 py-3 text-sm text-gray-300">
        <p>Preview only: clears every waiver and event typed in here, and puts the made-up people back.</p>
        <ActionButton action={startOverAction} label="Start over" busy="Clearing" confirm="Yes, clear it all" />
      </div>
    </>
  );
}

function Downloads({ title, note, eventId, who }: { title: string; note: string; eventId: string; who: "owner" | "organizer" }) {
  const q = who === "organizer" ? "?for=organizer" : "";
  return (
    <div>
      <h3 className="font-semibold text-white">{title}</h3>
      <p className="text-sm text-gray-300">{note}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a className={downCls} href={`/waivers/event/${eventId}/files${q}`}><Download aria-hidden className="h-4 w-4" /> All waivers (PDFs)</a>
        <a className={downCls} href={`/waivers/event/${eventId}/list${q}`}><Download aria-hidden className="h-4 w-4" /> List (spreadsheet)</a>
      </div>
    </div>
  );
}

const EMAIL: Record<string, string> = { done: "Yes", failed: "No, it didn't send", held: "No, not on this preview", off: "No, email isn't connected" };
/** The legal name, and what they go by in the queue. */
const names = (people: { first: string; last: string; handle?: string }[]) => new Intl.ListFormat("en-US").format(people.map((p) => fullName(p) + (p.handle ? ` (${p.handle})` : "")));

function Row({ w }: { w: Listed }) {
  const sent = (kind: string) => w.copies.find((c) => c.kind === kind)?.status;
  const facts = [
    ["Signed", shortWhen(w.signed_at)],
    ["Phone", phone(w.mobile)],
    ["Record number", recordNumber(w)],
    ["Waiver version", versionLine(w.version).replace(/^Waiver version (\d+), (.*)$/, "$1 ($2)")],
    ["Emailed copy", EMAIL[sent("email") ?? ""] ?? "Sending"],
  ];
  return (
    <li className={cardCls}>
      <p className="text-lg font-semibold text-white">{names([...(w.plays ? [w] : []), ...w.kids])}</p>
      {!w.plays && <p className="text-[#ECECEC]">Signed for by {fullName(w)}, who isn&apos;t playing</p>}
      {w.replaced_by && <p className="font-semibold text-amber-300">Replaced by a newer copy</p>}
      {sent("backup") === "failed" && <p className="font-semibold text-[#FF8A8A]">The backup didn&apos;t save</p>}
      <dl className="mt-2 space-y-1">
        {facts.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-32 shrink-0 text-gray-300">{label}:</dt>
            <dd className="min-w-0 text-white">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 flex flex-wrap gap-x-5">
        <a className={`inline-flex min-h-11 items-center ${linkCls}`} href={`/waivers/${w.id}`}>Open waiver</a>
        <a className={`inline-flex min-h-11 items-center ${linkCls}`} href={`/waivers/${w.id}/email`}>See the email</a>
      </p>
    </li>
  );
}

/** The code players scan at this event. */
function EventCode({ event, url }: { event: WaiverEvent; url: string }) {
  const qr = qrPath(url);
  return (
    <div className="border-t border-white/15 pt-4">
      <h3 className="font-semibold text-white">QR code for this event</h3>
      <p className="text-sm text-gray-300">Players scan it to sign, and their waivers are filed under {event.name}.</p>
      <svg role="img" aria-label={`QR code for ${event.name}`} viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} shapeRendering="crispEdges" className="mt-3 w-full max-w-60 rounded-lg bg-white">
        <path d={qr.path} fill="#0B0F14" />
      </svg>
      <div className="mt-3 flex flex-wrap gap-2">
        <a className={downCls} href={`/waivers/event/${event.id}/qr`}><Download aria-hidden className="h-4 w-4" /> Download</a>
        <a className={downCls} href={`/waivers/event/${event.id}/qr?as=sign`} target="_blank"><Printer aria-hidden className="h-4 w-4" /> Print</a>
      </div>
      <p className="mt-2 text-sm text-gray-300">Preview only: this code opens the preview, so don&apos;t print it for a real event.</p>
    </div>
  );
}
