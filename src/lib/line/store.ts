import "server-only";
import { randomBytes } from "node:crypto";
import { arizonaToday } from "@/lib/waiver/waiver";
import { db, type Sql } from "@/lib/waiver/store/db";
import type { WaiverEvent } from "@/lib/waiver/store/store";
import { MAX_PLAYERS } from "./join";
import { planGames } from "./plan";

export type Status = "gathering" | "waiting" | "called" | "done" | "left";
type Row = { id: string; group_id: string | null; name: string; players: number; mobile: string; texts: boolean; status: Status; place: string | null; signers: string[]; game_id: string | null };
/** People called together: a group, or one phone's players. */
type Unit = { place: string; group: string | null; players: number; parties: Row[] };

/** What a phone sees about its own spot. Everyone else in the group is a "Sam P." name and a number of players, nothing more. */
export type Place = {
  status: Status; name: string; players: number; mobile: string; texts: boolean;
  /** Which slots, and how many games go first. Only while they're in line. */
  slots?: { from: number; to: number; gamesBefore: number };
  group?: { code: string; host: string; youHost: boolean; players: number; members: { name: string; players: number; you: boolean }[] };
};
export type Party = { signers: string[]; name: string; players: number; mobile: string; texts: boolean; textsHow: string | null; textsVersion: string | null };
export type Joined = { ok: true; place: Place } | { ok: false; already: Place } | { ok: false; message: string; room?: number };
/** What a group's link gives away before anyone checks in: one "Sam P." name, and whether it can still be joined. */
export type Invite = { code: string; host: string; open: boolean };

const today = () => arizonaToday().map((n) => String(n).padStart(2, "0")).join("-");
const COLS = "id, group_id, name, players, mobile, texts, status, place, signers, game_id";
const LATE = "That group is already in line, so nobody can be added.";

/** One change to an event's line at a time, so two phones can't take the same spot or overfill a group. */
async function changing<T>(event: WaiverEvent, work: (tx: Sql) => Promise<T>): Promise<T> {
  const s = await db();
  return (await s.begin(async (sql) => {
    const tx = sql as unknown as Sql;
    await tx`select pg_advisory_xact_lock(hashtext(${`line ${event.id}`}))`;
    return work(tx);
  })) as T;
}

const find = async (s: Sql, event: WaiverEvent, signers: string[]): Promise<Row | undefined> =>
  signers.length === 0 ? undefined : (await s<Row[]>`
    select ${s.unsafe(COLS)} from queue.parties where event_id = ${event.id} and day = ${today()} and signers && ${signers}::text[]
    and status <> 'left' order by joined_at desc limit 1`)[0];
const isIn = (r: Row | undefined): r is Row => Boolean(r) && r!.status !== "done";

function units(rows: Row[]): Unit[] {
  return [...Map.groupBy(rows, (r) => r.place!)].map(([place, parties]) => ({ place, group: parties[0].group_id, parties, players: parties.reduce((n, p) => n + p.players, 0) }));
}
const waiting = async (s: Sql, event: WaiverEvent) =>
  units(await s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where event_id = ${event.id} and day = ${today()} and status = 'waiting' order by place, joined_at`);

async function placeOf(s: Sql, event: WaiverEvent, me: Row): Promise<Place> {
  const out: Place = { status: me.status, name: me.name, players: me.players, mobile: me.mobile, texts: me.texts };
  if (me.group_id) {
    const [group] = await s<{ code: string }[]>`select code from queue.groups where id = ${me.group_id}`;
    // Whoever has been there longest runs it, so a group is never stuck when the one who started it leaves.
    const members = await s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where group_id = ${me.group_id} and status <> 'left' order by joined_at`;
    out.group = {
      code: group.code, host: members[0].name, youHost: members[0].id === me.id, players: members.reduce((n, m) => n + m.players, 0),
      members: members.map((m) => ({ name: m.name, players: m.players, you: m.id === me.id })),
    };
  }
  if (me.status === "waiting")
    for (const [gamesBefore, game] of planGames(await waiting(s, event)).entries()) {
      let from = 1;
      for (const u of game) {
        if (u.place === me.place) out.slots = { from, to: from + u.players - 1, gamesBefore };
        from += u.players;
      }
    }
  return out;
}

const add = async (tx: Sql, event: WaiverEvent, p: Party, group: string | null): Promise<Row> =>
  (await tx<Row[]>`
    insert into queue.parties (event_id, day, group_id, signers, name, players, mobile, texts, texts_how, texts_version, status, place)
    values (${event.id}, ${today()}, ${group}, ${p.signers}::text[], ${p.name}, ${p.players}, ${p.mobile}, ${p.texts}, ${p.textsHow}, ${p.textsVersion},
            ${group ? "gathering" : "waiting"}, ${group ? null : tx`nextval('queue.places')`}) returning ${tx.unsafe(COLS)}`)[0];

/** Where these waivers are today, or null when they aren't in line or in a group. */
export async function myPlace(event: WaiverEvent, signers: string[]): Promise<Place | null> {
  const s = await db();
  const me = await find(s, event, signers);
  return me ? placeOf(s, event, me) : null;
}

export async function joinAlone(event: WaiverEvent, p: Party): Promise<Joined> {
  return changing(event, async (tx) => {
    const now = await find(tx, event, p.signers);
    if (isIn(now)) return { ok: false, already: await placeOf(tx, event, now) };
    return { ok: true, place: await placeOf(tx, event, await add(tx, event, p, null)) };
  });
}

export async function startGroup(event: WaiverEvent, p: Party): Promise<Joined> {
  return changing(event, async (tx) => {
    const now = await find(tx, event, p.signers);
    if (isIn(now)) return { ok: false, already: await placeOf(tx, event, now) };
    const code = randomBytes(9).toString("base64url");
    const [group] = await tx<{ id: string }[]>`insert into queue.groups (event_id, day, code) values (${event.id}, ${today()}, ${code}) returning id`;
    return { ok: true, place: await placeOf(tx, event, await add(tx, event, p, group.id)) };
  });
}

/** Today's group behind a link, with its members, oldest first. */
async function groupBy(s: Sql, event: WaiverEvent, code: string): Promise<{ id: string; members: Row[] } | null> {
  const [group] = await s<{ id: string }[]>`select id from queue.groups where code = ${code} and event_id = ${event.id} and day = ${today()}`;
  if (!group) return null;
  const members = await s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where group_id = ${group.id} and status <> 'left' order by joined_at`;
  return members.length > 0 ? { id: group.id, members } : null;
}

export async function invite(event: WaiverEvent, code: string): Promise<Invite | null> {
  const group = await groupBy(await db(), event, code);
  return group && { code, host: group.members[0].name, open: group.members[0].status === "gathering" };
}

export async function joinGroup(event: WaiverEvent, p: Party, code: string): Promise<Joined> {
  return changing(event, async (tx) => {
    const now = await find(tx, event, p.signers);
    if (isIn(now)) return { ok: false, already: await placeOf(tx, event, now) };
    const group = await groupBy(tx, event, code);
    if (!group) return { ok: false, message: "That group isn't there anymore. Ask your friend for a new link, or join the line yourself." };
    if (group.members[0].status !== "gathering") return { ok: false, message: `${LATE} You can still join the line yourself.` };
    const room = MAX_PLAYERS - group.members.reduce((n, m) => n + m.players, 0);
    if (p.players > room)
      return { ok: false, room, message: room === 0 ? `That group is full. One game holds ${MAX_PLAYERS} players.` : `That group has room for ${room} more ${room === 1 ? "player" : "players"}. One game holds ${MAX_PLAYERS}.` };
    return { ok: true, place: await placeOf(tx, event, await add(tx, event, p, group.id)) };
  });
}

/** "We're all here": the whole group goes in line at once, back to back. Only the one who runs the group can do it. */
export async function groupIn(event: WaiverEvent, signers: string[]): Promise<Place | null> {
  return changing(event, async (tx) => {
    const me = await find(tx, event, signers);
    if (!me) return null;
    if (me.status === "gathering" && (await placeOf(tx, event, me)).group?.youHost) {
      const [{ place }] = await tx<{ place: string }[]>`select nextval('queue.places') as place`;
      await tx`update queue.parties set status = 'waiting', place = ${place} where group_id = ${me.group_id} and status = 'gathering'`;
    }
    return placeOf(tx, event, (await find(tx, event, signers))!);
  });
}

/** Takes only this phone's players out. The rest of a group keeps its place. */
export async function leave(event: WaiverEvent, signers: string[]): Promise<void> {
  await changing(event, async (tx) => {
    const me = await find(tx, event, signers);
    if (me && me.status !== "done") await tx`update queue.parties set status = 'left' where id = ${me.id}`;
  });
}

export type BoardUnit = { key: string; group: boolean; players: number; from: number; to: number; parties: { name: string; players: number }[] };
export type Board = { ready: BoardUnit[]; onDeck: BoardUnit[]; later: { players: number; games: number }; wouldText: string[]; noTexts: string[] };

function forBoard(game: Unit[]): BoardUnit[] {
  let from = 1;
  return game.map((u) => {
    const unit = { key: u.place, group: u.group !== null, players: u.players, from, to: from + u.players - 1, parties: u.parties.map((p) => ({ name: p.name, players: p.players })) };
    from += u.players;
    return unit;
  });
}

/** Ready-Up is the game that was called. On-Deck is the next one. Names are "Sam P." only. */
export async function board(event: WaiverEvent): Promise<Board> {
  const s = await db();
  const [called, line] = await Promise.all([
    s<Row[]>`select ${s.unsafe(COLS)} from queue.parties where event_id = ${event.id} and day = ${today()} and status = 'called' order by place, joined_at`,
    waiting(s, event),
  ]);
  const [next = [], ...later] = planGames(line);
  return {
    ready: forBoard(units(called)), onDeck: forBoard(next),
    later: { games: later.length, players: later.flat().reduce((n, u) => n + u.players, 0) },
    wouldText: called.filter((p) => p.texts).map((p) => p.name), noTexts: called.filter((p) => !p.texts).map((p) => p.name),
  };
}

/** Moves On-Deck up to Ready-Up. Everyone in it is called at the same moment. */
export async function callNextGame(event: WaiverEvent): Promise<void> {
  await changing(event, async (tx) => {
    await tx`update queue.parties set status = 'done' where event_id = ${event.id} and day = ${today()} and status = 'called'`;
    const [next] = planGames(await waiting(tx, event));
    if (!next) return;
    const ids = next.flatMap((u) => u.parties.map((p) => p.id));
    const [game] = await tx<{ id: string }[]>`insert into queue.games (event_id, day) values (${event.id}, ${today()}) returning id`;
    await tx`update queue.parties set status = 'called', game_id = ${game.id} where id in ${tx(ids)}`;
    await tx`insert into queue.texts (party_id, game_id) select id, game_id from queue.parties where id in ${tx(ids)} and texts`;
  });
}

const MADE_UP: Record<"ten" | "six" | "one", [string, number][]> = {
  ten: [["Alex R.", 1], ["Morgan C.", 2], ["Jamie W.", 4], ["Chris B.", 3]],
  six: [["Kim A.", 1], ["Lou F.", 1], ["Nico G.", 2], ["Rae H.", 1], ["Toni J.", 1]],
  one: [["Quinn V.", 1]],
};
/** Preview only: made-up players, so the board has something to show. */
export async function addMadeUp(event: WaiverEvent, kind: keyof typeof MADE_UP): Promise<void> {
  await changing(event, async (tx) => {
    let group: string | null = null;
    if (kind === "six") [{ id: group }] = await tx<{ id: string }[]>`insert into queue.groups (event_id, day, code) values (${event.id}, ${today()}, ${randomBytes(9).toString("base64url")}) returning id`;
    for (const [name, players] of MADE_UP[kind]) await add(tx, event, { signers: [], name, players, mobile: "", texts: players !== 2, textsHow: null, textsVersion: null }, group);
    if (!group) return;
    const [{ place }] = await tx<{ place: string }[]>`select nextval('queue.places') as place`;
    await tx`update queue.parties set status = 'waiting', place = ${place} where group_id = ${group}`;
  });
}

/** Preview only: empties today's line. */
export async function clearLine(event: WaiverEvent): Promise<void> {
  await changing(event, async (tx) => {
    await tx`delete from queue.parties where event_id = ${event.id}`;
    await tx`delete from queue.groups where event_id = ${event.id}`;
    await tx`delete from queue.games where event_id = ${event.id}`;
  });
}
