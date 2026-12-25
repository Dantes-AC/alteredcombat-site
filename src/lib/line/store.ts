import "server-only";
import { randomBytes } from "node:crypto";
import { ageOn, arizonaToday } from "@/lib/waiver/waiver";
import { db, type Sql } from "@/lib/waiver/store/db";
import { usDate, type SavedWaiver, type WaiverEvent } from "@/lib/waiver/store/store";
import { ACTIVATIONS, theQueue, type Kind, type Limits } from "./activations";
import { planGames } from "./plan";
import { seat, seatTeams } from "./seats";
import { pickTeams, redSlots, teamAt, type Ask, type Side } from "./teams";
import { fitHeadsUp, paceOf, waitFor, type HeadsUp, type Pace, type Wait, type Went } from "./wait";

export type Status = "gathering" | "waiting" | "called" | "done" | "left";
type Row = { id: string; kind: Kind; group_id: string | null; name: string; players: number; mobile: string; texts: boolean; heads_up: HeadsUp | null; status: Status; place: string | null; color: number | null; signers: string[]; /** Same team or against each other. */ sides: Ask | null; people: { id: string; name: string; legal: string | null; slot: number | null; pinned: boolean; moved: boolean; dob: string | null }[] };
/** People called together: a group, or one phone's players. */
type Unit = { place: string; players: number; parties: Row[] };

/** What a phone sees about one spot. A family can have more than one, since each player can be in a different queue. Everyone else in the group is a handle or a "Sam P." name, nothing more. */
export type Place = {
  id: string; /** Which queue, and how many are in one of its games. */ kind: Kind; size: number; status: Status; mobile: string; texts: boolean;
  /** Everyone who gets called with them. They have a slot once they're on a deck. */
  people: { name: string; /** "Sam P.", only for this phone's own players, and only when they go by something else. */ legal?: string; you: boolean; slot?: number; /** Their team changed after it was on this screen. */ moved?: boolean }[];
  /** How many slots are red, from the top. Only in a queue with teams. */
  red?: number; /** What the party asked for: the same team or against each other. */ sides?: Ask;
  /** What the board shows for both decks, once they're in line. */
  decks?: { ready: BoardParty[]; onDeck: BoardParty[] };
  /** Only while they're waiting: everyone who got in line before them and hasn't gone in yet, plus one. Someone who joined later never counts, so it only goes down. */
  number?: number;
  /** Only while they're waiting: the wait for the game they'd really be in. */
  wait?: Wait;
  /** Only while they're waiting behind On Deck 1: whether they're On Deck 2, and how many games go first, On Deck 1 included. */
  onDeck?: boolean;
  /** How many minutes before their game the first text goes out, and whether it already has. */
  headsUp?: HeadsUp;
  told?: boolean;
  gamesBefore?: number;
  group?: { code: string; host: string; youHost: boolean };
};
export type Party = { signers: string[]; /** For a family that joins on one phone. A group answers when everyone's there. */ sides?: Ask; /** Which person on which waiver, the name to show, and who they are, from whoOn. */ people: { waiver: string | null; person: number | null; name: string; legal?: string | null; who?: string }[]; mobile: string; texts: boolean; headsUp?: unknown; textsHow: string | null; textsVersion: string | null };
export type Joined = { ok: true; place: Place } | { ok: false; already: Place } | { ok: false; message: string; /** Who's playing is the thing to fix. */ who?: boolean };
/** What a group's link gives away before anyone checks in: what one person goes by, and whether it can still be joined. */
export type Invite = { code: string; host: string; open: boolean; kind: Kind };

/** The queue starts fresh at 4 AM, not midnight, so nobody loses their spot at an event that runs late. */
export const queueDay = (now = new Date()) => arizonaToday(new Date(now.getTime() - 4 * 3_600_000)).map((n) => String(n).padStart(2, "0")).join("-");
const today = () => queueDay();
/** Whether an event's queue is open today. Its first day starts at 4 AM, and its last one runs until 4 AM the next morning. */
export const phase = (event: Pick<WaiverEvent, "starts_on" | "ends_on">, day = queueDay()): "before" | "open" | "over" => (day < event.starts_on ? "before" : day > event.ends_on ? "over" : "open");
const COLS = `id, kind, group_id, name, players, mobile, texts, heads_up, status, place, color, signers, coalesce((select g.sides from queue.groups g where g.id = parties.group_id), sides) as sides,
  (select coalesce(json_agg(json_build_object('id', n.id, 'name', n.name, 'legal', n.legal, 'slot', n.slot, 'pinned', n.pinned, 'moved', n.moved, 'dob', k.dob) order by n.position), '[]')
   from queue.players n left join waivers.kids k on k.waiver_id = n.waiver_id and k.position = n.person - 1 where n.party_id = parties.id) as people`;
const LATE = "That party is already in the queue, so nobody can be added.";
/** One activation's games: how many are in one, and whether it has teams. */
type Games = { size: number; teams: boolean };
const gamesOf = (event: WaiverEvent, kind: Kind): Games => { const a = event.activations.find((x) => x.kind === kind)!; return { size: a.players, teams: a.teams }; };
const sizeOf = (event: WaiverEvent, kind: Kind) => gamesOf(event, kind).size;

/** One change to an event's line at a time, so two phones can't take the same spot, overfill a group, or put someone in two queues. */
async function changing<T>(event: WaiverEvent, work: (tx: Sql) => Promise<T>): Promise<T> {
  const s = await db();
  return (await s.begin(async (sql) => {
    const tx = sql as unknown as Sql;
    await tx`select pg_advisory_xact_lock(hashtext(${`line ${event.id}`}))`;
    return work(tx);
  })) as T;
}

/** One of this phone's spots today, whatever became of it. */
const one = async (s: Sql, event: WaiverEvent, signers: string[], id: string): Promise<Row | undefined> =>
  signers.length === 0 || !/^[0-9a-f-]{36}$/.test(id) ? undefined : (await s<Row[]>`
    select ${s.unsafe(COLS)} from queue.parties where id = ${id} and event_id = ${event.id} and day = ${today()} and signers && ${signers}::text[] and status <> 'left'`)[0];

/**
 * The same person on any phone and any copy of a waiver. A kid is their name and birth date, so one on both parents' waivers is one kid.
 * Adults give no birth date, so an adult is their name and mobile number.
 */
const whoIs = (p: { first: string; last: string; dob?: string | null; mobile: string }) => JSON.stringify([p.first.toLowerCase(), p.last.toLowerCase(), p.dob ?? p.mobile]);

/** Everyone who has a spot right now, on any phone: in a party that's filling up, waiting, or called. After their game they're free again. */
async function inQueues(s: Sql, event: WaiverEvent): Promise<Map<string, { kind: Kind; party: string }>> {
  const rows = await s<{ first: string; last: string; dob: string | null; mobile: string; kind: Kind; party: string }[]>`
    select coalesce(k.first, w.first) as first, coalesce(k.last, w.last) as last, k.dob::text as dob, w.mobile, p.kind, p.id as party
    from queue.players n join queue.parties p on p.id = n.party_id join waivers.signed w on w.id = n.waiver_id
    left join waivers.kids k on k.waiver_id = n.waiver_id and k.position = n.person - 1
    where p.event_id = ${event.id} and p.day = ${today()} and p.status in ('gathering', 'waiting', 'called')`;
  return new Map(rows.map((r) => [whoIs(r), { kind: r.kind, party: r.party }]));
}

/** Who each player is, by player id, from the waivers themselves. */
function people(waivers: SavedWaiver[]): Map<string, { who: string; age: number | null }> {
  return new Map(waivers.flatMap((w) => [
    [`${w.id}.0`, { who: whoIs({ first: w.first, last: w.last, mobile: w.mobile }), age: null }] as const,
    ...w.kids.map((k, i) => [`${w.id}.${i + 1}`, { who: whoIs({ ...k, mobile: w.mobile }), age: ageOn(usDate(k.dob)) }] as const),
  ]));
}
export const whoOn = (waivers: SavedWaiver[], id: string) => people(waivers).get(id)?.who;

/** Who can't join what, and why. The phone uses it to explain, and the server checks again when they join. */
export async function limits(event: WaiverEvent, waivers: SavedWaiver[]): Promise<Limits> {
  const busy = await inQueues(await db(), event);
  return Object.fromEntries([...people(waivers)].map(([id, { who, age }]) => [id, {
    inQueue: busy.get(who)?.kind, tooYoung: ACTIVATIONS.filter((a) => age !== null && age < a.minAge).map((a) => a.kind),
  }]));
}

function units(rows: Row[]): Unit[] {
  return [...Map.groupBy(rows, (r) => r.place!)].map(([place, parties]) => ({ place, parties, players: parties.reduce((n, p) => n + p.players, 0) }));
}
/** On Deck 1, in the order they joined. */
const deckOne = async (s: Sql, event: WaiverEvent, kind: Kind) =>
  units(await s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where event_id = ${event.id} and day = ${today()} and kind = ${kind} and status = 'called' order by place, joined_at`);
/** Everyone behind it. */
const waiting = async (s: Sql, event: WaiverEvent, kind: Kind) =>
  units(await s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where event_id = ${event.id} and day = ${today()} and kind = ${kind} and status = 'waiting' order by place, joined_at`);

async function placeOf(s: Sql, event: WaiverEvent, me: Row): Promise<Place> {
  const rules = gamesOf(event, me.kind);
  const out: Place = { id: me.id, kind: me.kind, size: rules.size, red: rules.teams ? redSlots(rules.size) : undefined, sides: me.sides ?? undefined, status: me.status, mobile: me.mobile, texts: me.texts, headsUp: me.heads_up ?? undefined, people: [] };
  let members = [me];
  if (me.group_id) {
    const [group] = await s<{ code: string }[]>`select code from queue.groups where id = ${me.group_id}`;
    // Whoever has been there longest runs it, so a group is never stuck when the one who started it leaves.
    members = await s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where group_id = ${me.group_id} and status <> 'left' order by joined_at`;
    out.group = { code: group.code, host: members[0].name, youHost: members[0].id === me.id };
  }
  let slots: number[] = [];
  if (me.status === "waiting" || me.status === "called") {
    // Read together, so a game going in between two looks can't show a number that jumps back up.
    const all = await s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where event_id = ${event.id} and day = ${today()} and kind = ${me.kind} and status in ('called', 'waiting') order by place, joined_at`;
    const [ready, line] = [units(all.filter((p) => p.status === "called")), units(all.filter((p) => p.status === "waiting"))];
    const games = planGames(line, out.size);
    out.decks = { ready: forBoard(ready, rules), onDeck: forBoard(games[0] ?? [], rules) };
    const at = games.findIndex((game) => game.some((unit) => unit.place === me.place));
    if (me.status === "waiting" && at >= 0) {
      if (at === 0) slots = seated(games[at], rules)[games[at].findIndex((unit) => unit.place === me.place)].slots;
      const now = await pace(s, event, me.kind);
      out.onDeck = at === 0;
      out.gamesBefore = at + 1;
      out.wait = { minutes: waitFor(now, at + 1), playing: now.playing };
      out.number = 1 + [...ready, ...line].filter((u) => Number(u.place) < Number(me.place)).reduce((n, u) => n + u.players, 0);
    }
  }
  if (me.status === "waiting")
    out.told = (await s`select 1 from queue.notices where party_id = ${me.id} and deck = 2 and texted`).length > 0;
  out.people = members.flatMap((m) => m.people.map((p) => ({ name: p.name, legal: (m.id === me.id && p.legal) || undefined, you: m.id === me.id, slot: p.slot ?? undefined, moved: p.moved || undefined })));
  if (slots.length > 0) out.people.forEach((p, i) => { p.slot = slots[i]; });
  return out;
}

const everyone = (u: Unit) => u.parties.flatMap((p) => p.people);
/**
 * Everyone's slot and color in one game. Those are saved for both decks, so this only works out what isn't. With teams, a slot is also a team.
 * settled is who was on On Deck 1 already. Everyone else can still change teams, but only when there's no other way.
 */
function seated(game: Unit[], { size, teams }: Games, settled?: Unit[], movingUp = false) {
  const seats = game.map((u) => ({ slots: everyone(u).map((p) => p.slot), color: u.parties[0].color }));
  if (!teams) return seat(seats, size);
  const sides = game.map((u): Side => ({
    ask: u.parties[0].sides ?? "same", settled: !settled || settled.includes(u),
    people: everyone(u).map((p) => ({ young: p.dob ? Math.max(0, 18 - (ageOn(usDate(p.dob)) ?? 18)) : 0, had: p.slot ? teamAt(p.slot, size) : null, pinned: p.pinned })),
  }));
  const picked = pickTeams(sides, size, movingUp);
  return seatTeams(seats.map((s, i) => ({ ...s, teams: picked[i] })), size);
}

/** The first player's name stands for the party: it's on the friends' link, and in "Sam's party". */
async function add(tx: Sql, event: WaiverEvent, kind: Kind, p: Party, group: string | null): Promise<Row> {
  const [{ id }] = await tx<{ id: string }[]>`
    insert into queue.parties (event_id, day, kind, group_id, signers, name, players, mobile, texts, heads_up, texts_how, texts_version, sides, status, place)
    values (${event.id}, ${today()}, ${kind}, ${group}, ${p.signers}::text[], ${p.people[0].name}, ${p.people.length}, ${p.mobile}, ${p.texts}, ${p.texts && p.headsUp ? Number(p.headsUp) : null}, ${p.textsHow}, ${p.textsVersion}, ${p.sides ?? null},
            ${group ? "gathering" : "waiting"}, ${group ? null : tx`nextval('queue.places')`}) returning id`;
  await tx`insert into queue.players ${tx(p.people.map((who, position) => ({ party_id: id, position, waiver_id: who.waiver, person: who.person, name: who.name, legal: who.legal ?? null })))}`;
  return (await tx<Row[]>`select ${tx.unsafe(COLS)} from queue.parties where id = ${id}`)[0];
}

/** Every spot this phone's people have right now, oldest first. */
export async function myPlaces(event: WaiverEvent, signers: string[]): Promise<Place[]> {
  if (signers.length === 0) return [];
  const s = await db();
  const mine = await s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where event_id = ${event.id} and day = ${today()} and signers && ${signers}::text[]
    and status in ('gathering', 'waiting', 'called') order by joined_at`;
  return Promise.all(mine.map((me) => placeOf(s, event, me)));
}

/** One spot, or null when it's gone. After their game it says "done". */
export async function myPlace(event: WaiverEvent, signers: string[], id: string): Promise<Place | null> {
  const s = await db();
  const me = await one(s, event, signers, id);
  return me ? placeOf(s, event, me) : null;
}

/** Nobody is ever in two queues. It goes by player, not by phone, so a family can split up. Runs inside changing, so two phones can't both get through. */
async function already(tx: Sql, event: WaiverEvent, kind: Kind, p: Party): Promise<Joined | null> {
  const busy = await inQueues(tx, event);
  const hits = p.people.flatMap((x) => { const at = x.who && busy.get(x.who); return at ? [{ name: x.legal ?? x.name, ...at }] : []; });
  if (hits.length === 0) return null;
  // A second tap, or a retry after a weak signal hid the first answer: it's the spot they already have.
  const [first] = hits;
  const me = hits.length === p.people.length && first.kind === kind && hits.every((h) => h.party === first.party) && (await one(tx, event, p.signers, first.party));
  if (me) return { ok: false, already: await placeOf(tx, event, me) };
  const names = new Intl.ListFormat("en-US").format(hits.map((h) => h.name));
  const where = new Set(hits.map((h) => h.kind)).size > 1 ? "a queue" : theQueue(first.kind, event.activations.length > 1);
  return { ok: false, who: true, message: `${names} ${hits.length > 1 ? "are" : "is"} already in ${where}. You can only be in one queue at a time.` };
}

export async function joinAlone(event: WaiverEvent, kind: Kind, p: Party): Promise<Joined> {
  return changing(event, async (tx) => {
    const stop = await already(tx, event, kind, p);
    if (stop) return stop;
    const me = await add(tx, event, kind, p, null);
    await settle(tx, event, kind, me.id);
    return { ok: true, place: await placeOf(tx, event, (await one(tx, event, p.signers, me.id))!) };
  });
}

export async function startGroup(event: WaiverEvent, kind: Kind, p: Party): Promise<Joined> {
  return changing(event, async (tx) => {
    const stop = await already(tx, event, kind, p);
    if (stop) return stop;
    const code = randomBytes(9).toString("base64url");
    const [group] = await tx<{ id: string }[]>`insert into queue.groups (event_id, day, kind, code) values (${event.id}, ${today()}, ${kind}, ${code}) returning id`;
    return { ok: true, place: await placeOf(tx, event, await add(tx, event, kind, p, group.id)) };
  });
}

/** Today's group behind a link, with its members, oldest first. */
async function groupBy(s: Sql, event: WaiverEvent, code: string): Promise<{ id: string; kind: Kind; members: Row[] } | null> {
  const [group] = await s<{ id: string; kind: Kind }[]>`select id, kind from queue.groups where code = ${code} and event_id = ${event.id} and day = ${today()}`;
  if (!group) return null;
  const members = await s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where group_id = ${group.id} and status <> 'left' order by joined_at`;
  return members.length > 0 ? { ...group, members } : null;
}

export async function invite(event: WaiverEvent, code: string): Promise<Invite | null> {
  const group = await groupBy(await db(), event, code);
  return group && { code, host: group.members[0].name, open: group.members[0].status === "gathering", kind: group.kind };
}

export async function joinGroup(event: WaiverEvent, p: Party, code: string): Promise<Joined> {
  return changing(event, async (tx) => {
    const group = await groupBy(tx, event, code);
    const stop = group && (await already(tx, event, group.kind, p));
    if (stop) return stop;
    if (!group) return { ok: false, message: "That party isn't there anymore. Ask your friend for a new link, or join the queue yourself." };
    if (group.members[0].status !== "gathering") return { ok: false, message: `${LATE} You can still join the queue yourself.` };
    const size = sizeOf(event, group.kind);
    const room = size - group.members.reduce((n, m) => n + m.players, 0);
    if (p.people.length > room)
      return { ok: false, who: room > 0, message: room === 0 ? `That party is full. One game holds ${size} players.` : `That party has room for ${room} more ${room === 1 ? "player" : "players"}. One game holds ${size}.` };
    return { ok: true, place: await placeOf(tx, event, await add(tx, event, group.kind, p, group.id)) };
  });
}

/** "We're all here": the whole group goes in line at once, back to back. Only the one who runs the group can do it. */
export async function groupIn(event: WaiverEvent, signers: string[], id: string, sides: Ask = "same"): Promise<Place | null> {
  return changing(event, async (tx) => {
    const me = await one(tx, event, signers, id);
    if (!me) return null;
    if (me.status === "gathering" && (await placeOf(tx, event, me)).group?.youHost) {
      const [{ place }] = await tx<{ place: string }[]>`select nextval('queue.places') as place`;
      await tx`update queue.groups set sides = ${sides} where id = ${me.group_id}`;
      await tx`update queue.parties set status = 'waiting', place = ${place} where group_id = ${me.group_id} and status = 'gathering'`;
      // The rest of the group may not be looking at their phones.
      const all = await tx<{ id: string }[]>`select id from queue.parties where group_id = ${me.group_id} and status = 'waiting'`;
      await settle(tx, event, me.kind, me.id, all.map((p) => p.id));
    }
    return placeOf(tx, event, (await one(tx, event, signers, id))!);
  });
}

/** Takes only this phone's players out. The rest of a group keeps its place. */
export async function leave(event: WaiverEvent, signers: string[], id: string): Promise<void> {
  await changing(event, async (tx) => {
    const me = await one(tx, event, signers, id);
    if (me && me.status !== "done") await tx`update queue.parties set status = 'left' where id = ${me.id}`;
    if (me && me.status !== "done") await tx`update queue.players set slot = null where party_id = ${me.id}`;
    if (me && me.status !== "done") await settle(tx, event, me.kind);
  });
}

/** People called together, each with their own slot. Someone alone has no color. */
export type BoardParty = { color: number | null; players: { name: string; slot: number }[] };
/** texted is who a text would have gone to. Someone who landed on a deck the moment they joined saw it on their screen. */
export type Board = { /** How many are in a game. */ size: number; /** How many slots are red, from the top. Nothing when there are no teams. */ red?: number; ready: BoardParty[]; onDeck: BoardParty[]; later: { players: number }; texted: { deck1: string[]; headsUp: string[] }; /** Minutes for one game, on average. */ average: number };

const forBoard = (game: Unit[], rules: Games): BoardParty[] => seated(game, rules).map(({ slots, color }, i) => ({ color, players: everyone(game[i]).map((p, j) => ({ name: p.name, slot: slots[j] })) }));

/** On Deck 1 goes in next. On Deck 2 goes in after them. Names are a handle or "Sam P.", never both. */
export async function board(event: WaiverEvent, kind: Kind): Promise<Board> {
  const s = await db();
  const rules = gamesOf(event, kind);
  const { size } = rules;
  await headsUps(s, event, kind);
  const [ready, line, now] = await Promise.all([deckOne(s, event, kind), waiting(s, event, kind), pace(s, event, kind)]);
  const [next = [], ...later] = planGames(line, size);
  const told = await s<{ party_id: string; deck: number }[]>`select n.party_id, n.deck from queue.notices n join queue.parties p on p.id = n.party_id where p.event_id = ${event.id} and p.day = ${today()} and p.kind = ${kind} and n.texted`;
  const texted = (game: Unit[], deck: number) => game.flatMap((u) => u.parties).filter((p) => told.some((n) => n.party_id === p.id && n.deck === deck)).map((p) => p.name);
  return {
    size, red: rules.teams ? redSlots(size) : undefined, ready: forBoard(ready, rules), onDeck: forBoard(next, rules), later: { players: later.flat().reduce((n, u) => n + u.players, 0) },
    texted: { deck1: texted(ready, 1), headsUp: texted([...next, ...later.flat()], 2) }, average: Math.round(now.average),
  };
}

const pace = async (s: Sql, event: WaiverEvent, kind: Kind): Promise<Pace> =>
  paceOf(await s<Went[]>`select called_at as at, next_ready as "nextReady" from queue.games where event_id = ${event.id} and kind = ${kind} order by called_at desc limit 40`);

/** The wait for a party of 1, of 2, and so on up to most, each where it would really land. */
export async function waits(event: WaiverEvent, kind: Kind, most: number): Promise<Wait[]> {
  const s = await db();
  const [now, ready, line] = await Promise.all([pace(s, event, kind), deckOne(s, event, kind), waiting(s, event, kind)]);
  const size = sizeOf(event, kind);
  return Array.from({ length: Math.min(Math.max(1, most), size) }, (_, i) => {
    const me = { players: i + 1 };
    return { minutes: waitFor(now, planGames([...ready, ...line, me], size).findIndex((game) => game.includes(me))), playing: now.playing };
  });
}

/**
 * The first text: at the time they picked, or once they're On Deck 2 if that comes first. It never goes twice, even if the wait grows again.
 * Time alone can make one due. The preview looks whenever the board does. The real version needs a job that looks every minute.
 */
async function headsUps(s: Sql, event: WaiverEvent, kind: Kind, justJoined?: string): Promise<void> {
  const [now, line] = await Promise.all([pace(s, event, kind), waiting(s, event, kind)]);
  const told = new Set((await s<{ id: string }[]>`select party_id as id from queue.notices n join queue.parties p on p.id = n.party_id where p.event_id = ${event.id} and p.status = 'waiting' and n.deck = 2`).map((n) => n.id));
  for (const [i, game] of planGames(line, sizeOf(event, kind)).entries())
    for (const party of game.flatMap((u) => u.parties).filter((p) => !told.has(p.id)))
      if (i === 0 || (party.heads_up !== null && waitFor(now, i + 1) <= party.heads_up))
        await s`insert into queue.notices (party_id, deck, texted) values (${party.id}, 2, ${party.texts && party.id !== justJoined}) on conflict do nothing`;
}

/** Someone can't ask for a time that has already passed, so it becomes the next shorter one, or on deck. Checked as they get in line. */
async function fitHeadsUps(tx: Sql, event: WaiverEvent, kind: Kind, ids: string[]): Promise<void> {
  const [now, line] = await Promise.all([pace(tx, event, kind), waiting(tx, event, kind)]);
  for (const [i, game] of planGames(line, sizeOf(event, kind)).entries())
    for (const party of game.flatMap((u) => u.parties))
      if (party.heads_up !== null && ids.includes(party.id)) await tx`update queue.parties set heads_up = ${fitHeadsUp(party.heads_up, waitFor(now, i + 1))} where id = ${party.id}`;
}

/** Saves the slots and colors for one deck. */
async function save(tx: Sql, game: Unit[], rules: Games, settled: Unit[] = [], movingUp = false): Promise<void> {
  const seats = seated(game, rules, settled, movingUp);
  const other = (had: number | null, slot: number) => rules.teams && had !== null && teamAt(had, rules.size) !== teamAt(slot, rules.size);
  const players = game.flatMap((u, i) => everyone(u).map((p, j) => ({ id: p.id, slot: seats[i].slots[j], had: p.slot, moved: p.moved || other(p.slot, seats[i].slots[j]) }))).filter((p) => p.slot !== p.had);
  const parties = game.flatMap((u, i) => u.parties.map((p) => ({ id: p.id, color: seats[i].color, had: p.color }))).filter((p) => p.color !== p.had);
  if (players.length > 0) await tx`update queue.players n set slot = v.slot, moved = v.moved = 1 from unnest(${players.map((p) => p.id)}::uuid[], ${players.map((p) => p.slot)}::int[], ${players.map((p) => (p.moved ? 1 : 0))}::int[]) as v(id, slot, moved) where n.id = v.id`;
  if (parties.length > 0) await tx`update queue.parties p set color = v.color from unnest(${parties.map((p) => p.id)}::uuid[], ${parties.map((p) => p.color)}::int[]) as v(id, color) where p.id = v.id`;
}

/**
 * Fills On Deck 1 from the front of the line, and notes who is due a text. Runs after every change.
 * A party stays together. One that doesn't fit in the open slots waits, whoever fits behind it takes them, and it goes first in the next game.
 * With teams, they're set when a game reaches On Deck 1. After that nobody on it changes teams, whoever comes or goes.
 * justJoined is the party whose phone is in someone's hand right now. They see where they are on their screen, so they don't get a text about it.
 */
async function settle(tx: Sql, event: WaiverEvent, kind: Kind, justJoined?: string, gettingIn: string[] = justJoined ? [justJoined] : []): Promise<void> {
  const rules = gamesOf(event, kind);
  const { size } = rules;
  const ready = await deckOne(tx, event, kind);
  const line = await waiting(tx, event, kind);
  const [fits = []] = planGames([...ready, ...line], size);
  const up = line.filter((u) => fits.includes(u));
  if (up.length > 0) await tx`update queue.parties set status = 'called' where id in ${tx(up.flatMap((u) => u.parties.map((p) => p.id)))}`;
  // On Deck 2 keeps its slots and colors too, so nothing jumps when it moves up. Nobody behind it has any yet.
  const [next = [], ...later] = planGames(line.filter((u) => !up.includes(u)), size);
  await save(tx, [...ready, ...up], rules, ready, up.length > 0);
  await save(tx, next, rules);
  const none = later.flat().flatMap((u) => u.parties.map((p) => p.id));
  if (none.length > 0) {
    await tx`update queue.players set slot = null, pinned = false, moved = false where slot is not null and party_id in ${tx(none)}`;
    await tx`update queue.parties set color = null where color is not null and id in ${tx(none)}`;
  }
  for (const party of up.flatMap((u) => u.parties))
    await tx`insert into queue.notices (party_id, deck, texted) values (${party.id}, 1, ${party.texts && party.id !== justJoined}) on conflict do nothing`;
  if (gettingIn.length > 0) await fitHeadsUps(tx, event, kind, gettingIn);
  await headsUps(tx, event, kind, justJoined);
}

/** Crew only: two players in one game trade places, or one takes an open slot. Names come along so a board that's a few seconds old can't move the wrong person. True when it's done. */
export async function swap(event: WaiverEvent, kind: Kind, deck: 1 | 2, a: { slot: number; name: string }, b: { slot: number; name: string | null }): Promise<boolean> {
  return changing(event, async (tx) => {
    const rules = gamesOf(event, kind);
    const game = deck === 1 ? await deckOne(tx, event, kind) : planGames(await waiting(tx, event, kind), rules.size)[0] ?? [];
    const at = (slot: number) => game.flatMap(everyone).find((p) => p.slot === slot);
    const [one, two] = [at(a.slot), at(b.slot)];
    if (!rules.teams || !Number.isInteger(b.slot) || b.slot < 1 || b.slot > rules.size || !one || one.name !== a.name || (two?.name ?? null) !== b.name || teamAt(a.slot, rules.size) === teamAt(b.slot, rules.size)) return false;
    // Pinned, so nothing that happens later undoes what crew did.
    await tx`update queue.players set slot = ${b.slot}, pinned = true, moved = true where id = ${one.id}`;
    if (two) await tx`update queue.players set slot = ${a.slot}, pinned = true, moved = true where id = ${two.id}`;
    await settle(tx, event, kind);
    return true;
  });
}

/** The crew's button. On Deck 1 goes in, On Deck 2 moves up, and the next ones in line fill in behind. */
export async function goIn(event: WaiverEvent, kind: Kind): Promise<void> {
  await changing(event, async (tx) => {
    const ready = await deckOne(tx, event, kind);
    if (ready.length === 0) return settle(tx, event, kind);
    const [game] = await tx<{ id: string }[]>`insert into queue.games (event_id, day, kind) values (${event.id}, ${today()}, ${kind}) returning id`;
    await tx`update queue.parties set status = 'done', game_id = ${game.id} where id in ${tx(ready.flatMap((u) => u.parties.map((p) => p.id)))}`;
    await settle(tx, event, kind);
    await tx`update queue.games set next_ready = ${(await deckOne(tx, event, kind)).length > 0} where id = ${game.id}`;
  });
}

const MADE_UP: Record<"ten" | "six" | "pairs" | "one", string[][]> = {
  ten: [["Alex R."], ["Turbo Wombat", "Casey C."], ["Jamie W.", "Blaze", "Reese W.", "Mo"], ["Chris B.", "Emery B.", "Logan B."]],
  six: [["Kim A."], ["GLOWWORM MAX"], ["Nico G.", "Remy G."], ["Rae H."], ["Toni J."]],
  pairs: ["Riley M.", "Viper", "Quinn S.", "Echo", "Parker N.", "Rocket", "Avery J.", "Maverick", "Ziggy", "SHADOW FOX"].map((name, i) => [name, ["Taylor B.", "Lee V.", "Drew K.", "Sky F.", "Hayden C."][i % 5]]),
  one: [["Quinn V."]],
};
/** Preview only: made-up players, so the board has something to show. */
export async function addMadeUp(event: WaiverEvent, kind: Kind, what: keyof typeof MADE_UP): Promise<void> {
  // A party bigger than a game would never be called.
  if (what === "six" && sizeOf(event, kind) < 6) return;
  await changing(event, async (tx) => {
    let group: string | null = null;
    if (what === "six") [{ id: group }] = await tx<{ id: string }[]>`insert into queue.groups (event_id, day, kind, code) values (${event.id}, ${today()}, ${kind}, ${randomBytes(9).toString("base64url")}) returning id`;
    // Some of them want to play against each other, so the board shows both.
    for (const [i, names] of MADE_UP[what].entries()) await add(tx, event, kind, { signers: [], sides: (what === "pairs" ? i % 3 === 2 : names.length === 3) ? "against" : "same", people: names.map((name) => ({ waiver: null, person: null, name })), mobile: "", texts: names.length !== 2, headsUp: 30, textsHow: null, textsVersion: null }, group);
    if (!group) return settle(tx, event, kind);
    const [{ place }] = await tx<{ place: string }[]>`select nextval('queue.places') as place`;
    await tx`update queue.parties set status = 'waiting', place = ${place} where group_id = ${group}`;
    await settle(tx, event, kind);
  });
}

/** Preview only: empties one queue. */
export async function clearLine(event: WaiverEvent, kind: Kind): Promise<void> {
  await changing(event, async (tx) => {
    await tx`delete from queue.parties where event_id = ${event.id} and kind = ${kind}`;
    await tx`delete from queue.groups where event_id = ${event.id} and kind = ${kind}`;
    await tx`delete from queue.games where event_id = ${event.id} and kind = ${kind}`;
  });
}
