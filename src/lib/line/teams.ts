/** Same team, or against each other. Whoever starts a party answers once for everyone. */
export type Ask = "same" | "against";
export type Team = "red" | "blue";
/** One player. young is how many years under 18 they are, and 0 for an adult or anyone with no birth date. It only ever sorts, and never shows. */
export type Member = { young: number; /** The team they're on now, if they have one. */ had: Team | null; /** Crew put them there, so they stay. */ pinned?: boolean };
export type Side = { ask: Ask; /** Already on On Deck 1, where nobody changes teams. */ settled: boolean; people: Member[] };

/** How many slots are red. Red is on top, and takes the extra one when a game is an odd size. */
export const redSlots = (size: number) => Math.ceil(size / 2);
export const teamAt = (slot: number, size: number): Team => (slot <= redSlots(size) ? "red" : "blue");

/** How many of a party on one team go to the other one, because a team only holds half a game. */
export const overflow = (players: number, size: number) => Math.max(0, players - redSlots(size));

/** One way to put a party on teams, and what it costs. */
type Way = { red: number; young: number; split: number; moves: number; teams: Team[] };

function ways({ ask, settled, people }: Side): Way[] {
  const n = people.length;
  const way = (teams: Team[]): Way => {
    const loose = teams.filter((_, i) => !people[i].pinned);
    const reds = loose.filter((t) => t === "red").length;
    const [less, more] = [Math.min(reds, loose.length - reds), Math.max(reds, loose.length - reds)];
    return {
      red: teams.filter((t) => t === "red").length, young: teams.reduce((sum, t, i) => sum + (t === "red" ? people[i].young : 0), 0),
      // Splitting up people who asked to be together is a little worse than putting two together who asked to play each other.
      split: loose.length < 2 ? 0 : ask === "same" ? less * 3 : Math.floor((more - less) / 2) * 2,
      moves: teams.filter((t, i) => people[i].had !== null && people[i].had !== t).length, teams,
    };
  };
  if (settled && people.every((p) => p.had)) return [way(people.map((p) => p.had!))];
  const stuck = (i: number) => (people[i].had && (people[i].pinned || settled) ? people[i].had : null);
  if (ask === "same") {
    // When some have to go to the other side, it's whoever was added last. An adult goes with them, and one stays if there are two.
    const old = people.map((_, i) => i).filter((i) => !stuck(i)).sort((a, b) => people[a].young - people[b].young || b - a);
    const grown = old.filter((i) => people[i].young === 0);
    const first = [...grown.slice(0, Math.max(1, grown.length - 1)), ...old.filter((i) => people[i].young > 0), ...grown.slice(Math.max(1, grown.length - 1))];
    const all = people.every((p) => p.had) ? [way(people.map((p) => p.had!))] : [];
    for (let few = 0; few <= old.length / 2; few++)
      for (const [mine, other] of [["red", "blue"], ["blue", "red"]] as const) {
        const gone = first.slice(0, few);
        all.push(way(people.map((_, i) => stuck(i) ?? (gone.includes(i) ? other : mine))));
      }
    return all;
  }
  // Against each other: every number of reds and every spread of ages, each with the fewest people changing teams.
  let at = new Map<string, { red: number; young: number; moves: number; teams: Team[] }>([["", { red: 0, young: 0, moves: 0, teams: [] }]]);
  for (let i = 0; i < n; i++) {
    const next: typeof at = new Map();
    for (const w of at.values()) for (const t of ["red", "blue"] as const) {
      if (stuck(i) && stuck(i) !== t) continue;
      const to = { red: w.red + (t === "red" ? 1 : 0), young: w.young + (t === "red" ? people[i].young : 0), moves: w.moves + (people[i].had && people[i].had !== t ? 1 : 0), teams: [...w.teams, t] };
      const key = `${to.red} ${to.young}`;
      if (!next.has(key) || next.get(key)!.moves > to.moves) next.set(key, to);
    }
    at = next;
  }
  return [...at.values()].map((w) => way(w.teams));
}

/**
 * Puts everyone in one game on red or blue. Each side holds half the game, so a full one is always even. In this order:
 * parties get what they asked for, the fewest people change teams, the sides are as even as they can be, and ages are spread across them.
 * Nobody who's settled ever moves. movingUp is the moment a game reaches On Deck 1, the last chance to even out the sides, so there even sides come before not moving anyone.
 */
export function pickTeams(game: Side[], size: number, movingUp = false): Team[][] {
  const [reds, blues] = [redSlots(size), size - redSlots(size)];
  const total = game.reduce((n, g) => n + g.people.length, 0);
  const young = game.reduce((n, g) => n + g.people.reduce((sum, p) => sum + p.young, 0), 0);
  type Sum = { red: number; young: number; cost: number; way: Way | null; before: Sum | null };
  let at = new Map<number, Sum>([[0, { red: 0, young: 0, cost: 0, way: null, before: null }]]);
  let sofar = 0;
  for (const side of game) {
    sofar += side.people.length;
    const next: typeof at = new Map();
    const choices = ways(side);
    for (const sum of at.values()) for (const way of choices) {
      const red = sum.red + way.red;
      if (red > reds || sofar - red > blues) continue;
      const years = sum.young + way.young;
      const key = years * 100 + red;
      const cost = sum.cost + way.split * 1000 + way.moves;
      const has = next.get(key);
      if (!has || cost < has.cost) next.set(key, { red, young: years, cost, way, before: sum });
    }
    at = next;
  }
  const uneven = (s: Sum) => Math.abs(2 * s.red - total);
  const ages = (s: Sum) => Math.abs(2 * s.young - young);
  const split = (s: Sum) => Math.floor(s.cost / 1000);
  const [best] = [...at.values()].sort((a, b) => split(a) - split(b) || (movingUp ? uneven(a) - uneven(b) : 0) || a.cost - b.cost || uneven(a) - uneven(b) || ages(a) - ages(b) || b.red - a.red);
  if (!best) {
    // A game can only get here if its size changed, or crew swapped someone, after teams were set. Loosen those one at a time.
    if (game.some((g) => g.people.some((p) => p.pinned))) return pickTeams(game.map((g) => ({ ...g, people: g.people.map((p) => ({ ...p, pinned: false })) })), size, movingUp);
    if (game.some((g) => g.settled)) return pickTeams(game.map((g) => ({ ...g, settled: false })), size, movingUp);
    throw new Error("More players than slots");
  }
  const out: Team[][] = [];
  for (let s: Sum | null = best; s?.way; s = s.before) out.unshift(s.way.teams);
  return out;
}
