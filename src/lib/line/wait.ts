/** How far before their game someone can ask to hear from us, in minutes. The first one is already picked. */
export const HEADS_UPS = [30, 45, 60] as const;
export type HeadsUp = (typeof HEADS_UPS)[number];

/** Until a game has been timed, a game takes this long, door to door. */
export const USUAL_GAME = 15;
/** The last this many games set the average. */
const RECENT = 10;
/** Longer than this between two games was a break, and shorter was a slip of the finger. Neither counts. */
const REAL_GAME = [3, 30] as const;

/** When a game went in, and whether the next one was already waiting for it to finish. */
export type Went = { at: Date; nextReady: boolean };
/** average is how long a game takes. left is what's left of the one being played, never below zero. */
export type Pace = { average: number; left: number; playing: boolean };

/**
 * How fast this queue is moving, from when its games went in, newest first. Nobody has to press anything when a game ends:
 * with the next group ready, one game going in means the last one is done. With nobody ready, the time until the next one isn't a game, so it doesn't count.
 */
export function paceOf(games: Went[], now = new Date()): Pace {
  const minutes = (a: Date, b: Date) => (a.getTime() - b.getTime()) / 60000;
  const timed = games.slice(1).flatMap((g, i) => (g.nextReady ? [minutes(games[i].at, g.at)] : []))
    .filter((m) => m >= REAL_GAME[0] && m <= REAL_GAME[1]).slice(0, RECENT);
  const average = timed.length > 0 ? timed.reduce((a, b) => a + b, 0) / timed.length : USUAL_GAME;
  const gone = games.length > 0 ? minutes(now, games[0].at) : Infinity;
  return { average, left: Math.max(0, average - gone), playing: gone <= REAL_GAME[1] };
}

/** Minutes until their game goes in, to the nearest 5. ahead is how many games are between the one being played and theirs. */
export function waitFor(pace: Pace, ahead: number): number {
  return Math.max(ahead > 0 ? 5 : 0, Math.round((pace.left + ahead * pace.average) / 5) * 5);
}

/** What the screen shows before someone joins. playing says whether a game is on, so a short wait isn't called no wait. */
export type Wait = { minutes: number; playing: boolean };

export function sayWait(wait: Wait): string {
  return wait.minutes === 0 && !wait.playing ? "There's no wait right now. You'd be in the next game." : `Your estimated wait is ${shortWait(wait)}.`;
}

/** The same in a few words, for a list of queues: "about 30 minutes". */
export function shortWait({ minutes, playing }: Wait): string {
  if (minutes === 0) return playing ? "under 5 minutes" : "no wait right now";
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  const parts = [...(h ? [`${h} ${h === 1 ? "hour" : "hours"}`] : []), ...(m ? [`${m} minutes`] : [])];
  return `about ${parts.join(" and ")}`;
}

/** Only times that are still ahead of them. */
export const headsUpsFor = (minutes: number): HeadsUp[] => HEADS_UPS.filter((h) => h < minutes);

/** The time they picked, or the next shorter one that still fits. null means the text goes out once they're on deck. */
export function fitHeadsUp(picked: unknown, minutes: number): HeadsUp | null {
  return headsUpsFor(minutes).findLast((h) => h <= Number(picked)) ?? null;
}
