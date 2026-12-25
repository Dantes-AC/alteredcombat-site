import { Download, Search } from "lucide-react";
import { backupReady } from "@/lib/waiver/store/backup";
import { storeReady } from "@/lib/waiver/store/db";
import { driveConnected, driveFolders, driveSetUp } from "@/lib/waiver/store/drive";
import { ownerOnly } from "@/lib/waiver/store/guard";
import { listEvents, personKey, searchWaivers, type Listed } from "@/lib/waiver/store/store";
import { fullName, phone, recordNumber, shortWhen } from "@/lib/waiver/store/words";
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
            {events.map((e) => <option key={e.id} value={e.id}>{e.name}, {dates(e)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="q" className={labelCls}>Name or mobile number</label>
          <input id="q" name="q" defaultValue={q} autoComplete="off" className={inputCls} />
        </div>
        <button className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#41C8F5] px-6 font-bold text-[#0B0F14] hover:bg-[#6fd6f8]">
          <Search aria-hidden className="h-5 w-5" /> Find
        </button>
      </form>

      {event && (
        <section className={`mt-6 space-y-4 ${cardCls}`}>
          <div>
            <h2 className="text-lg font-semibold text-white">Download {event.name}</h2>
            <p className="text-sm text-gray-300">Everyone who signed there, plus everyone checked in there with a waiver already on record.</p>
          </div>
          <Downloads title="For you" note="Everything, with birth dates, mobile numbers, and emails." eventId={event.id} who="owner" />
          <Downloads title="For the organizer" note="No birth dates, mobile numbers, emails, or device details." eventId={event.id} who="organizer" />
          {folder && <a className={linkCls} href={`https://drive.google.com/drive/folders/${folder}`} target="_blank" rel="noreferrer">Open this event&apos;s private Google Drive folder</a>}
          <p className="text-sm text-gray-300">Link for this event&apos;s QR code: <a className={linkCls} href={`/play?e=${event.code}`}>/play?e={event.code}</a></p>
        </section>
      )}

      <h2 className="mt-8 text-lg font-semibold text-white">
        {total === 0 ? "No waivers found" : `${total.toLocaleString("en-US")} ${total === 1 ? "waiver" : "waivers"}`}{total > SHOWN && `, newest ${SHOWN} shown`}
      </h2>
      <ul className="mt-3 space-y-3">{list.map((w) => <Row key={w.id} w={w} atEvent={Boolean(event)} />)}</ul>

      <section className={`mt-10 space-y-3 ${cardCls}`}>
        <h2 className="text-lg font-semibold text-white">Extra copies</h2>
        <ul className="space-y-1 text-[#ECECEC]">
          <li><strong className="text-white">Backup in Vercel:</strong> {backupReady() ? "on" : "not connected yet"}</li>
          <li>
            <strong className="text-white">Google Drive:</strong>{" "}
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

const EMAIL: Record<string, string> = { done: "sent", failed: "didn’t send", held: "not sent on the preview", off: "not connected" };

function Row({ w, atEvent }: { w: Listed; atEvent: boolean }) {
  const email = w.copies.find((c) => c.kind === "email");
  const backup = w.copies.find((c) => c.kind === "backup");
  const inLine = [{ first: w.first, last: w.last }, ...w.kids].filter((p) => w.games.has(personKey(w.mobile, p)));
  return (
    <li className={cardCls}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="text-lg font-semibold text-white">{fullName(w)}{!w.plays && <span className="text-base font-normal text-gray-300"> (not playing)</span>}</p>
        <p className="text-gray-300">{phone(w.mobile)}</p>
      </div>
      {w.kids.length > 0 && <p className="text-[#ECECEC]">Kids: {new Intl.ListFormat("en-US").format(w.kids.map(fullName))}</p>}
      <p className="mt-1 text-sm text-gray-300">Signed {shortWhen(w.signed_at)}{w.event_name ? ` at ${w.event_name}` : ""}. {w.version}. Record {recordNumber(w)}.</p>
      {(w.onRecord || w.replaced_by) && (
        <p className="mt-1 text-sm font-semibold text-white">{[atEvent && w.onRecord && "Came with this one already on record.", w.replaced_by && "Replaced by a newer copy."].filter(Boolean).join(" ")}</p>
      )}
      {inLine.length > 0 && <p className="mt-1 text-sm font-semibold text-white">Joined the queue: {new Intl.ListFormat("en-US").format(inLine.map(fullName))}</p>}
      <p className="mt-1 text-sm text-gray-300">Emailed copy: {EMAIL[email?.status ?? ""] ?? "on its way"}{backup?.status === "failed" && ". Backup didn’t save"}</p>
      <p className="mt-2 flex flex-wrap gap-x-5">
        <a className={`inline-flex min-h-11 items-center ${linkCls}`} href={`/waivers/${w.id}/pdf`} target="_blank">Open waiver</a>
        <a className={`inline-flex min-h-11 items-center ${linkCls}`} href={`/waivers/${w.id}/pdf?for=organizer`} target="_blank">Without private details</a>
        <a className={`inline-flex min-h-11 items-center ${linkCls}`} href={`/waivers/${w.id}/email`}>See the email</a>
      </p>
    </li>
  );
}

function dates(e: { starts_on: string; ends_on: string }): string {
  const day = (d: string) => new Date(`${d}T12:00:00-07:00`).toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" });
  return e.starts_on === e.ends_on ? day(e.starts_on) : `${day(e.starts_on)} to ${day(e.ends_on)}`;
}
