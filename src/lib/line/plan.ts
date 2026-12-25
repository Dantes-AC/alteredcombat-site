import { MAX_PLAYERS } from "./join";

/**
 * Splits the line into games. Nobody who joined together is ever split up.
 * When the next ones don't fit in what's left of a game, whoever fits next takes those spots,
 * and the ones who didn't fit go first in the next game.
 */
export function planGames<T extends { players: number }>(line: T[], size = MAX_PLAYERS): T[][] {
  const games: T[][] = [];
  let left = line;
  while (left.length > 0) {
    let room = size;
    const game: T[] = [];
    const later: T[] = [];
    for (const u of left) {
      if (u.players <= room) {
        game.push(u);
        room -= u.players;
      } else later.push(u);
    }
    // Nothing bigger than a game can join, so this only stops a loop that would never end.
    if (game.length === 0) break;
    games.push(game);
    left = later;
  }
  return games;
}
