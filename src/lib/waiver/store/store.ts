import "server-only";
import { ACTIVATIONS, type Activation, type Kind } from "@/lib/line/activations";
import { MAX_PLAYERS } from "@/lib/line/join";
import { normalizePhone } from "@/lib/line/phone";
import { ageOn, arizonaToday, checkBoxes, checkKids, checkPeople, shortName, type Adult, type Errors, type Kid, type Mode, type SignedCopy } from "../waiver";
import { checkHandle, tidyHandle } from "../handle";
import { newCopyScreens, newWaiverScreens, type Line } from "../screens";
import { WAIVER_VERSION } from "../wording";
import { db, type Sql } from "./db";
import { phone } from "./words";
import { saveWording, type Wording } from "./wordings";

export type WaiverEvent = { id: string; code: string; name: string; starts_on: string; ends_on: string; /** What people can play there. Never empty. */ activations: Activation[] };
export type Person = { first: string; last: string; /** What they go by in the queue. It goes on no copy of the waiver. */ handle?: string };
/** Everything on one signed waiver. Only the owner's page and the copies made from it ever see this. */
export type SavedWaiver = Person & {
  id: string; event_id: string | null; event_name: string | null; event_code: string | null; mobile: string; email: string; plays: boolean; offers: boolean | null; guardian: boolean;
  replaces: string | null; replaced_by: string | null; ip: string; device: string; signed_at: Date; version: string; wording: string;
  kids: (Person & { dob: string })[];
  /** Every line they saw and what they filled in, kept from the moment they signed. Their copy is written from this. */
  screens: Line[];
};
export type Signing = { ok: true; id: string } | { ok: false; errors: Errors } | { ok: false; message: string };
type Where = { ip: string; device: string };

const EVENT_COLS = `id, code, name, starts_on::text as starts_on, ends_on::text as ends_on,
  (select json_agg(json_build_object('kind', a.kind, 'players', a.players, 'teams', a.teams)) from queue.activations a where a.event_id = events.id) as activations`;
type EventRow = Omit<WaiverEvent, "activations"> & { activations: (Omit<Activation, "teams"> & { teams: boolean | null })[] | null };
const asEvent = (e: EventRow): WaiverEvent => ({
  ...e, activations: ACTIVATIONS.flatMap(({ kind, teams }) => (e.activations ?? [{ kind: "laser", players: MAX_PLAYERS, teams: null }]).filter((a) => a.kind === kind).map((a) => ({ kind, players: a.players, teams: (a.teams ?? teams) && a.players > 1 }))),
});
export const kindsAt = (event: Pick<WaiverEvent, "activations">): Kind[] => event.activations.map((a) => a.kind);
/** 04/09/2015 for the forms, from the database's 2015-04-09. */
export const usDate = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;
const isoDate = (us: string) => `${us.slice(6, 10)}-${us.slice(0, 2)}-${us.slice(3, 5)}`;
const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);

export async function listEvents(): Promise<WaiverEvent[]> {
  const s = await db();
  return (await s<EventRow[]>`select ${s.unsafe(EVENT_COLS)} from waivers.events order by starts_on desc, name`).map(asEvent);
}

/** The event in the link. With no event in it, the one going on today: the latest to start, and of those, the longest. */
export async function currentEvent(code: string | null): Promise<WaiverEvent | null> {
  const s = await db();
  const [y, m, d] = arizonaToday();
  const today = `${y}-${m}-${d}`;
  const [event] = code
    ? await s<EventRow[]>`select ${s.unsafe(EVENT_COLS)} from waivers.events where code = ${code}`
    : await s<EventRow[]>`select ${s.unsafe(EVENT_COLS)} from waivers.events where ${today}::date between starts_on and ends_on order by starts_on desc, ends_on desc limit 1`;
  return event ? asEvent(event) : null;
}

export async function addEvent(name: string, from: string, to: string, activations: Activation[]): Promise<void> {
  const s = await db();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "event";
  await s.begin(async (sql) => {
    const tx = sql as unknown as Sql;
    const [{ id }] = await tx<{ id: string }[]>`insert into waivers.events (code, name, starts_on, ends_on) values (${`${slug}-${crypto.randomUUID().slice(0, 4)}`}, ${name}, ${from}, ${to}) returning id`;
    await tx`insert into queue.activations ${tx(activations.map((a) => ({ event_id: id, kind: a.kind, players: a.players, teams: a.teams })))}`;
  });
}

/** For the made-up people, and anything signed on the preview before the screens were kept. A real waiver always has its own. */
function sampleScreens(w: Omit<Row, "screens">, kids: SavedWaiver["kids"]): Line[] {
  return newWaiverScreens({
    version: w.version, mode: w.plays ? (kids.length > 0 ? "both" : "self") : "kids", adult: { ...w, mobile: phone(w.mobile) }, offers: w.offers ?? false, onlyMe: kids.length === 0, here: ["laser"],
    kids: kids.map((k) => ({ ...k, dob: usDate(k.dob) })), day: arizonaToday(w.signed_at),
  });
}

type Row = Omit<SavedWaiver, "kids" | "screens"> & { screens: Line[] | null };
async function load(s: Sql, where: ReturnType<Sql>): Promise<SavedWaiver[]> {
  const rows = await s<Row[]>`
    select w.id, w.event_id, e.name as event_name, e.code as event_code, w.first, w.last, w.mobile, w.email, w.plays, w.offers, w.guardian, w.replaces,
           (select n.id from waivers.signed n where n.replaces = w.id) as replaced_by, w.ip, w.device, w.signed_at, w.screens, t.version, w.wording_sha256 as wording
    from waivers.signed w join waivers.wordings t on t.sha256 = w.wording_sha256 left join waivers.events e on e.id = w.event_id
    where ${where} order by w.signed_at, w.id`;
  if (rows.length === 0) return [];
  const kids = await s<(Person & { waiver_id: string; dob: string })[]>`
    select waiver_id, first, last, dob::text as dob from waivers.kids where waiver_id in ${s(rows.map((r) => r.id))} order by waiver_id, position`;
  const handles = await s<{ waiver_id: string; person: number; handle: string }[]>`select waiver_id, person, handle from waivers.handles where waiver_id in ${s(rows.map((r) => r.id))}`;
  const byWaiver = Map.groupBy(kids, (k) => k.waiver_id);
  const goesBy = new Map(handles.map((h) => [`${h.waiver_id}.${h.person}`, h.handle]));
  return rows.map((r) => {
    const kids = (byWaiver.get(r.id) ?? []).map(({ first, last, dob }, i) => ({ first, last, dob, handle: goesBy.get(`${r.id}.${i + 1}`) }));
    return { ...r, handle: goesBy.get(`${r.id}.0`), kids, screens: r.screens ?? sampleScreens(r, kids) };
  });
}

export async function getWaivers(ids: string[]): Promise<SavedWaiver[]> {
  const good = ids.filter(isId);
  if (good.length === 0) return [];
  const s = await db();
  return load(s, s`w.id in ${s(good)}`);
}

export async function getWording(sha: string): Promise<Wording> {
  const s = await db();
  const [w] = await s<Wording[]>`select version, body, agree_text as agree, guardian_text as guardian from waivers.wordings where sha256 = ${sha}`;
  return w;
}

/** What a player's phone gets to see: "Sam P." names, what they go by, and who has turned 18. No last names, birth dates, or contact details. */
export function forPlayers(w: SavedWaiver, today = arizonaToday()): SignedCopy {
  return {
    id: w.id, signer: shortName(w), signerPlays: w.plays, signedAt: w.signed_at.toISOString(), version: w.version,
    kids: w.kids.map(shortName), handles: Object.fromEntries([w, ...w.kids].flatMap((p, i) => (p.handle ? [[i, p.handle]] : []))),
    turned18: w.kids.filter((k) => (ageOn(usDate(k.dob), today) ?? 0) >= 18).map(shortName),
    offers: w.offers ?? undefined, replacedBy: w.replaced_by ?? undefined, event: w.event_name ?? undefined,
  };
}

/** Every waiver on a mobile number, older versions included, so the page can ask for a new signature. */
export async function findByMobile(mobile: string): Promise<SavedWaiver[]> {
  const number = normalizePhone(mobile);
  if (!number) return [];
  const s = await db();
  return load(s, s`w.mobile = ${number}`);
}

/** Preview only: a made-up number with no waiver on it, for trying the first signature. Once someone signs with it, the next one takes its place. */
export async function freshNumber(): Promise<string> {
  const s = await db();
  const [free] = await s<{ mobile: string }[]>`select m as mobile from (select '+1602555' || lpad(n::text, 4, '0') as m from generate_series(100, 199) n) t
    where not exists (select 1 from waivers.signed w where w.mobile = t.m) order by m limit 1`;
  return phone(free?.mobile ?? "+16025550100");
}

/** The address on a waiver and how its email went, or null while it's still going out. */
export async function emailedCopy(id: string): Promise<{ email: string; status: string | null } | null> {
  if (!isId(id)) return null;
  const s = await db();
  const [row] = await s<{ email: string; status: string | null }[]>`select w.email, c.status from waivers.signed w left join waivers.copies c on c.waiver_id = w.id and c.kind = 'email' where w.id = ${id}`;
  return row ?? null;
}

/** Notes that these waivers were checked at an event. A phone that checks twice in a row is one check. */
export async function noteCheck(event: WaiverEvent, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const s = await db();
  await s`insert into waivers.visits (event_id, waiver_id, kind)
          select ${event.id}, w.id, 'checked' from waivers.signed w where w.id in ${s(ids)}
          and not exists (select 1 from waivers.visits v where v.waiver_id = w.id and v.event_id = ${event.id} and v.at > now() - interval '10 minutes')`;
}

export type NewWaiver = { id: string; version: string; mode: Mode; adult: Adult; kids: Kid[]; agreed: boolean; guardian: boolean; offers: boolean; onlyMe: boolean; own: boolean };

/** A waiver filled out from scratch. Everything is checked again here, whatever the phone says. */
export async function signNew(input: NewWaiver, event: WaiverEvent, where: Where): Promise<Signing> {
  if (!["self", "both", "kids"].includes(input.mode)) return { ok: false, message: "Pick who's playing." };
  const errors = { ...checkPeople(input.mode, input.adult, input.kids, kindsAt(event)), ...checkBoxes(input.agreed, input.mode !== "self", input.guardian) };
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  if (input.mode === "self" && input.onlyMe !== true) return { ok: false, message: "Check the box that says this covers only you, or add your kids." };
  const mobile = normalizePhone(input.adult.mobile)!;
  const kids = input.mode === "self" ? [] : input.kids;
  return save({
    id: input.id, version: input.version, first: input.adult.first, last: input.adult.last, handle: input.mode === "kids" ? "" : input.adult.handle, mobile, email: input.adult.email,
    plays: input.mode !== "kids", offers: input.offers === true, guardian: input.mode !== "self", replaces: null,
    screens: newWaiverScreens({ version: input.version, mode: input.mode, own: input.own === true, adult: { ...input.adult, mobile: phone(mobile) }, kids, offers: input.offers === true, onlyMe: input.onlyMe === true, here: kindsAt(event), day: arizonaToday() }),
    kids: kids.map((k) => ({ first: k.first, last: k.last, handle: k.handle, dob: isoDate(k.dob) })),
  }, event, where);
}

export type NewCopy = { id: string; version: string; replaces: string; playing: boolean; added: Kid[]; agreed: boolean; guardian: boolean };

/** The same signer on a new copy: the kids still under 18, plus anyone added. The earlier copy stays exactly as it was signed. */
export async function signAgain(input: NewCopy, event: WaiverEvent, where: Where): Promise<Signing> {
  const [old] = await getWaivers([input.replaces]);
  if (!old || (old.replaced_by && old.replaced_by !== input.id)) return { ok: false, message: "That waiver has a newer copy. Check your number again." };
  const today = arizonaToday();
  const still = old.kids.filter((k) => (ageOn(usDate(k.dob), today) ?? 0) < 18);
  const errors: Errors = {
    ...(input.added.length > 0 ? checkKids(input.added, kindsAt(event), [shortName(old), ...old.kids.map(shortName)]) : {}),
    ...checkBoxes(input.agreed, still.length + input.added.length > 0, input.guardian),
  };
  if (!input.playing && still.length + input.added.length === 0) errors["nobody"] = "Nobody is playing on this waiver yet.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const kids = [...still, ...input.added.map((k) => ({ first: k.first, last: k.last, handle: k.handle, dob: isoDate(k.dob) }))];
  return save({
    id: input.id, version: input.version, first: old.first, last: old.last, handle: old.handle, mobile: old.mobile, email: old.email,
    plays: input.playing, offers: null, guardian: kids.length > 0, replaces: old.id, kids,
    screens: newCopyScreens({
      version: input.version,
      updated: old.version !== input.version, signer: { ...old, mobile: phone(old.mobile) }, played: old.plays, playing: input.playing,
      still: still.map((k) => ({ ...k, dob: usDate(k.dob) })), grown: old.kids.filter((k) => !still.includes(k)), added: input.added, here: kindsAt(event), day: today,
    }),
  }, event, where);
}

type Ready = Person & { id: string; version: string; mobile: string; email: string; plays: boolean; offers: boolean | null; guardian: boolean; replaces: string | null; kids: (Person & { dob: string })[]; screens: Line[] };

async function keepHandle(s: Sql, waiver: string, person: number, raw: unknown) {
  const handle = tidyHandle(raw);
  if (!handle || checkHandle(handle)) await s`delete from waivers.handles where waiver_id = ${waiver} and person = ${person}`;
  else await s`insert into waivers.handles (waiver_id, person, handle) values (${waiver}, ${person}, ${handle}) on conflict (waiver_id, person) do update set handle = excluded.handle`;
}

/** Changes what people on a waiver go by. The waiver itself stays as it was signed. Each id is the waiver and their place on it. */
export async function changeHandles(typed: Record<string, string>): Promise<void> {
  const s = await db();
  for (const [id, handle] of Object.entries(typed)) await keepHandle(s, id.split(".")[0], Number(id.split(".")[1]), handle);
}

/** All of it is saved, or none of it. The page only says "done" after this returns. */
async function save(w: Ready, event: WaiverEvent, where: Where): Promise<Signing> {
  if (!isId(w.id)) return { ok: false, message: "That didn't save. Reload the page and try again." };
  if (w.version !== WAIVER_VERSION) return { ok: false, message: "We've updated our waiver since you opened this page. Reload it to sign the new one." };
  if (w.kids.length > 30 || [w, ...w.kids].some((p) => p.first.trim().length > 60 || p.last.trim().length > 60) || w.email.length > 200)
    return { ok: false, message: "One of the names or the email address is too long." };
  const s = await db();
  return s.begin(async (sql): Promise<Signing> => {
    const tx = sql as unknown as Sql;
    const wording = await saveWording(tx);
    const [made] = await tx`
      insert into waivers.signed (id, event_id, wording_sha256, first, last, mobile, email, plays, offers, agreed, guardian, replaces, ip, device, screens)
      values (${w.id}, ${event.id}, ${wording}, ${w.first.trim()}, ${w.last.trim()}, ${w.mobile}, ${w.email.trim()}, ${w.plays}, ${w.offers}, true, ${w.guardian}, ${w.replaces}, ${where.ip}, ${where.device}, ${tx.json(w.screens as never)})
      on conflict do nothing returning id`;
    if (!made) {
      // A second tap, or a retry after a weak signal hid the first answer. The one already saved stands.
      const [same] = await tx`select 1 from waivers.signed where id = ${w.id} and mobile = ${w.mobile} and first = ${w.first.trim()} and last = ${w.last.trim()}`;
      return same ? { ok: true, id: w.id } : { ok: false, message: "That waiver has a newer copy. Check your number again." };
    }
    for (const [i, k] of w.kids.entries())
      await tx`insert into waivers.kids (waiver_id, position, first, last, dob) values (${w.id}, ${i}, ${k.first.trim()}, ${k.last.trim()}, ${k.dob})`;
    for (const [person, p] of [w, ...w.kids].entries()) await keepHandle(tx, w.id, person, p.handle);
    await tx`insert into waivers.visits (event_id, waiver_id, kind) values (${event.id}, ${w.id}, 'signed')`;
    return { ok: true, id: w.id };
  });
}

/**
 * A waiver in the owner's list. onRecord means they came to this event with one already signed at another.
 * games says who on it joined the line there, by personKey, and how many games they went in for.
 */
export type Listed = SavedWaiver & { onRecord: boolean; games: Map<string, number>; copies: { kind: string; status: string; detail: string }[] };

/** The same person on any copy signed from the same number, so a game still counts for them after a newer copy replaces theirs. */
export const personKey = (mobile: string, p: Person & { dob?: string }) => JSON.stringify([mobile, p.first, p.last, p.dob ?? ""]);

/** Who joined the line at an event, and how many games each went in for. Someone who left the line isn't counted. */
async function gamesAt(s: Sql, eventId: string): Promise<Map<string, number>> {
  const rows = await s<(Person & { mobile: string; dob: string | null; games: number })[]>`
    select w.mobile, coalesce(k.first, w.first) as first, coalesce(k.last, w.last) as last, k.dob::text as dob, count(*) filter (where p.status = 'done')::int as games
    from queue.players n join queue.parties p on p.id = n.party_id join waivers.signed w on w.id = n.waiver_id
    left join waivers.kids k on k.waiver_id = n.waiver_id and k.position = n.person - 1
    where p.event_id = ${eventId} and p.status not in ('gathering', 'left') group by 1, 2, 3, 4`;
  return new Map(rows.map((r) => [personKey(r.mobile, { ...r, dob: r.dob ?? undefined }), r.games]));
}

/**
 * One event's waivers: everyone who signed there, plus everyone checked in there with one already on record.
 * A copy that was replaced by another one at the same event is left out, so nobody is listed twice. With no event, it's every copy ever signed.
 */
export async function searchWaivers({ eventId, q = "", limit }: { eventId?: string; q?: string; limit?: number }): Promise<{ total: number; list: Listed[] }> {
  const s = await db();
  const text = q.trim().toLowerCase();
  const digits = text.replace(/\D/g, "");
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const isNumber = digits.length >= 3 && !/[a-z]/.test(text);
  const match = !text ? s`true` : isNumber ? s`w.mobile like ${`%${digits}%`}` : s`(lower(w.first || ' ' || w.last) like ${like} or exists
    (select 1 from waivers.kids k where k.waiver_id = w.id and lower(k.first || ' ' || k.last) like ${like})
    or exists (select 1 from waivers.handles h where h.waiver_id = w.id and lower(h.handle) like ${like}))`;
  const at = eventId && isId(eventId) ? s`exists (select 1 from waivers.visits v where v.waiver_id = w.id and v.event_id = ${eventId})
    and not exists (select 1 from waivers.signed n join waivers.visits v on v.waiver_id = n.id and v.event_id = ${eventId} where n.replaces = w.id)` : s`true`;
  const ids = await s<{ id: string }[]>`select w.id from waivers.signed w where ${match} and ${at} order by w.signed_at desc, w.id`;
  const page = limit ? ids.slice(0, limit) : ids;
  if (page.length === 0) return { total: 0, list: [] };
  const [rows, copies, games] = await Promise.all([
    load(s, s`w.id in ${s(page.map((r) => r.id))}`),
    s<{ waiver_id: string; kind: string; status: string; detail: string }[]>`select waiver_id, kind, status, detail from waivers.copies where waiver_id in ${s(page.map((r) => r.id))}`,
    eventId && isId(eventId) ? gamesAt(s, eventId) : new Map<string, number>(),
  ]);
  const byWaiver = Map.groupBy(copies, (c) => c.waiver_id);
  return { total: ids.length, list: rows.reverse().map((r) => ({ ...r, onRecord: Boolean(eventId) && r.event_id !== eventId, games, copies: byWaiver.get(r.id) ?? [] })) };
}

/** Clears everything typed in on the preview and puts the made-up people back. */
export async function startOver(): Promise<void> {
  const s = await db();
  await s.begin(async (sql) => {
    const tx = sql as unknown as Sql;
    await tx`select set_config('waivers.allow_delete', 'on', true)`;
    await tx`delete from waivers.visits`;
    await tx`delete from waivers.copies`;
    await tx`delete from waivers.kids`;
    await tx`delete from waivers.signed`;
    await tx`delete from waivers.events`;
    await tx`delete from waivers.settings where key in ('samples', 'sample handles', 'sample activations', 'sample later')`;
    const { seedSamples } = await import("./samples");
    await seedSamples(tx);
  });
}
