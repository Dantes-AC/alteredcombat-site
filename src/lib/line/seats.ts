import { MAX_PLAYERS } from "./join";
import { PARTY_COLORS } from "./party-colors";
import { redSlots, teamAt, type Team } from "./teams";

/** Slots side by side on the board. */
export const ACROSS = 5;

/** One party's slots, a slot for each player in order, and its color. A player who isn't on the board yet has no slot. */
export type Seats = { slots: (number | null)[]; color: number | null };

const rowOf = (slot: number) => Math.floor((slot - 1) / ACROSS);
const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
/** The slots right beside, above, and below one. */
const beside = (s: number, size: number) =>
  [s - 1, s + 1].filter((t) => t >= 1 && t <= size && rowOf(t) === rowOf(s)).concat([s - ACROSS, s + ACROSS].filter((t) => t >= 1 && t <= size));
/** One block, every slot touching another by a side. */
export function joined(slots: number[]): boolean {
  const seen = new Set([slots[0]]);
  for (const s of seen) for (const t of beside(s, Infinity)) if (slots.includes(t)) seen.add(t);
  return seen.size === slots.length;
}
/** The best shape: a party of five or fewer on one row, a bigger one straight on from the start of a row to the next. */
const straight = (slots: number[]) => {
  const first = Math.min(...slots);
  return Math.max(...slots) - first === slots.length - 1 && (slots.length <= ACROSS ? rowOf(first) === rowOf(first + slots.length - 1) : first % ACROSS === 1);
};
const places = (n: number, size: number) => range(1, Math.max(0, size - n + 1)).map((from) => range(from, n)).filter(straight);

/** Whoever already has one of these slots keeps it. The rest take what's left, in order. */
function give(had: (number | null)[], slots: number[]): number[] {
  const left = slots.filter((s) => !had.includes(s)).sort((a, b) => a - b);
  return had.map((s) => (s !== null && slots.includes(s) ? s : left.shift()!));
}
const moved = (had: (number | null)[], slots: number[]) => had.filter((s) => s !== null && !slots.includes(s)).length;

/**
 * Gives everyone in one game a slot, and gives each party a color no other party in that game has.
 * Each party is one joined block. In this order: a straight place that's open, a straight place for everyone with the fewest people
 * changing slots, a bent block that's open, and last, everyone along one winding path, where any mix of parties stays joined.
 * Given the same game again, it changes nothing.
 */
export function seat(game: Seats[], size = MAX_PLAYERS): { slots: number[]; color: number | null }[] {
  const [slots, colors] = [place(game.map((p) => p.slots), size), paint(game)];
  return slots.map((mine, i) => ({ slots: mine, color: colors[i] }));
}

/** The same, for a game with teams: red has the first half of the slots and blue has the rest. A party on both has one block and one color in each half. */
export function seatTeams(game: (Seats & { teams: Team[] })[], size = MAX_PLAYERS): { slots: number[]; color: number | null }[] {
  const colors = paint(game);
  const out = game.map(({ slots }, i) => ({ slots: slots.map(() => 0), color: colors[i] }));
  for (const [team, from, room] of [["red", 0, redSlots(size)], ["blue", redSlots(size), size - redSlots(size)]] as const) {
    const parts = game.flatMap(({ slots, teams }, i) => {
      const who = slots.flatMap((_, j) => (teams[j] === team ? [j] : []));
      return who.length === 0 ? [] : [{ i, who, had: who.map((j) => (slots[j] !== null && teamAt(slots[j], size) === team ? slots[j] - from : null)) }];
    });
    place(parts.map((p) => p.had), room).forEach((mine, k) => mine.forEach((slot, j) => { out[parts[k].i].slots[parts[k].who[j]] = slot + from; }));
  }
  return out;
}

/** Every party's color. One it already has stays, unless someone else in the game has it too. */
function paint(game: Seats[]): (number | null)[] {
  const used = new Set<number>();
  const colors = game.map(({ slots, color }) => {
    if (slots.length < 2 || color === null || used.has(color) || color >= PARTY_COLORS.length) return null;
    used.add(color);
    return color;
  });
  return game.map(({ slots }, i) => {
    if (slots.length < 2 || colors[i] !== null) return colors[i];
    const c = range(0, PARTY_COLORS.length).find((n) => !used.has(n))!;
    used.add(c);
    return c;
  });
}

/** Everyone's slot, party by party. */
function place(game: (number | null)[][], size: number): number[][] {
  const free = new Set(range(1, size));
  const none = (i: number) => game[i].map(() => null);
  // What each one has now. Nothing, for anyone new here.
  const had = game.map((slots, i): (number | null)[] => {
    const good = slots.every((s) => s !== null && free.has(s)) && new Set(slots).size === slots.length;
    if (!good) return none(i);
    slots.forEach((s) => free.delete(s!));
    return slots;
  });
  let at: (number[] | null)[] = had.map((slots) => (slots[0] === null ? null : (slots as number[])));
  const put = (i: number, slots: number[]) => {
    at[i]?.forEach((s) => free.add(s));
    at[i] = had[i] = give(had[i], slots);
    slots.forEach((s) => free.delete(s));
  };

  // Someone left the middle of a party: close it up. Only its own players move, if that's enough.
  const close = () => at.forEach((mine, i) => {
    if (!mine || straight(mine)) return;
    const [best] = places(mine.length, size).filter((p) => p.every((s) => free.has(s) || mine.includes(s))).sort((a, b) => moved(mine, a) - moved(mine, b));
    if (best) put(i, best);
    else if (!joined(mine)) {
      mine.forEach((s) => free.add(s));
      at[i] = null;
    }
  });
  close();

  game.forEach((slots, i) => {
    if (at[i]) return;
    const n = slots.length;
    // The tightest space that holds them, so the long ones stay open for bigger parties.
    const room = (p: number[]) => (n > ACROSS ? 0 : range(rowOf(p[0]) * ACROSS + 1, ACROSS).filter((s) => free.has(s)).length);
    const [open] = places(n, size).filter((p) => p.every((s) => free.has(s))).sort((a, b) => room(a) - room(b));
    if (open) return put(i, open);
    const here = had.map((h, j) => (at[j] || j === i ? h : null));
    const all = byRows(here, size);
    const bent = all ? null : bend(n, free, size);
    if (bent) return put(i, bent);
    const next = all ?? alongPath(here, size);
    at = next;
    next.forEach((p, j) => p && (had[j] = p));
    free.clear();
    range(1, size).filter((s) => !next.some((p) => p?.includes(s))).forEach((s) => free.add(s));
  });

  close();
  return at as number[][];
}

/** Everyone's slots once the parties have theirs. Anyone alone stays put if they can. Null when there's no room. */
function rest(had: ((number | null)[] | null)[], parties: Map<number, number[]>, size: number): (number[] | null)[] | null {
  const out = had.map((h, i) => (parties.has(i) ? give(h!, parties.get(i)!) : null));
  const open = new Set(range(1, size).filter((s) => !out.some((p) => p?.includes(s))));
  const alone = had.flatMap((h, i) => (h?.length === 1 ? [i] : []));
  for (const i of alone) if (had[i]![0] !== null && open.delete(had[i]![0]!)) out[i] = [had[i]![0]!];
  for (const i of alone) if (!out[i]) {
    const [s] = open;
    if (s === undefined) return null;
    open.delete(s);
    out[i] = [s];
  }
  return out;
}
/** Parties, biggest first, and how many people alone would have to move out of these slots. */
const bigFirst = (had: ((number | null)[] | null)[]) => had.flatMap((h, i) => (h && h.length > 1 ? [i] : [])).sort((a, b) => had[b]!.length - had[a]!.length);
const inTheWay = (had: ((number | null)[] | null)[], slots: number[]) => had.filter((h) => h?.length === 1 && h[0] !== null && slots.includes(h[0])).length;

/** Every party straight, with the fewest people changing slots. Null when no mix of rows works. */
function byRows(had: ((number | null)[] | null)[], size: number): (number[] | null)[] | null {
  const parties = bigFirst(had);
  const taken = new Set<number>();
  const now = new Map<number, number[]>();
  let best: Map<number, number[]> | null = null;
  let least = Infinity;
  let looks = 0;
  const look = (k: number, cost: number) => {
    if (++looks > 10000 || cost >= least) return;
    if (k === parties.length) {
      least = cost;
      best = new Map(now);
      return;
    }
    const h = had[parties[k]]!;
    const open = places(h.length, size).filter((p) => p.every((s) => !taken.has(s))).map((p) => ({ p, more: moved(h, p) + inTheWay(had, p) })).sort((a, b) => a.more - b.more);
    for (const { p, more } of open) {
      p.forEach((s) => taken.add(s));
      now.set(parties[k], p);
      look(k + 1, cost + more);
      p.forEach((s) => taken.delete(s));
    }
  };
  look(0, 0);
  return best && rest(had, best, size);
}

/** The neatest joined block of n open slots: the fewest rows, then the fewest edges. */
function bend(n: number, free: Set<number>, size: number): number[] | null {
  let best: number[] | null = null;
  let least = Infinity;
  let looks = 0;
  const seen = new Set<string>();
  const grow = (block: number[]) => {
    if (++looks > 5000) return;
    if (block.length === n) {
      const edges = block.reduce((sum, s) => sum + 4 - beside(s, size).filter((t) => block.includes(t)).length, 0);
      const cost = new Set(block.map(rowOf)).size * 100 + edges;
      if (cost < least) [best, least] = [block, cost];
      return;
    }
    for (const t of new Set(block.flatMap((s) => beside(s, size)))) {
      if (!free.has(t) || block.includes(t)) continue;
      const next = [...block, t].sort((a, b) => a - b);
      const key = next.join();
      if (!seen.has(key)) {
        seen.add(key);
        grow(next);
      }
    }
  };
  for (const s of free) grow([s]);
  return best;
}

/** One path that winds down the board, left to right and then back. Parties one after another on it are always joined, whatever their sizes. */
function alongPath(had: ((number | null)[] | null)[], size: number): (number[] | null)[] {
  const parties = bigFirst(had);
  const rows = range(0, Math.ceil(size / ACROSS)).map((r) => range(r * ACROSS + 1, ACROSS).filter((s) => s <= size));
  // A last row that isn't full can only be entered from its own end.
  const paths = [0, 1].map((turn) => rows.flatMap((row, r) => (r % 2 === turn ? row : [...row].reverse()))).filter((path) => path.every((s, i) => i === 0 || beside(s, size).includes(path[i - 1])));
  let best: Map<number, number[]> | null = null;
  let least = Infinity;
  let looks = 0;
  for (const path of paths) {
    const now = new Map<number, number[]>();
    const look = (from: number, cost: number) => {
      if (++looks > 10000 || cost >= least) return;
      if (now.size === parties.length) {
        least = cost;
        best = new Map(now);
        return;
      }
      const tried = new Set<string>();
      for (const i of parties) {
        const h = had[i]!;
        const same = h.join();
        if (now.has(i) || tried.has(same + h.length)) continue;
        tried.add(same + h.length);
        const p = path.slice(from, from + h.length);
        now.set(i, p);
        look(from + h.length, cost + (straight(p) ? 0 : 100) + moved(h, p) + inTheWay(had, p));
        now.delete(i);
      }
    };
    look(0, 0);
  }
  const all = best && rest(had, best, size);
  if (!all) throw new Error("More players than slots");
  return all;
}
