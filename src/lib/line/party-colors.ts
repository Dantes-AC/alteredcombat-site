/**
 * The colors behind parties on the board, used from the top. No two parties in one game share one, so it takes ten: a game holds ten parties of two.
 * They're this bright because the board only shows them at PARTY_STRENGTH. At 50, white reads on each, and no two look alike from across a room.
 * None is a clear red or blue, so a party never looks like a team. To change one, change it here.
 */
export const PARTY_COLORS = [
  "#55DDFF", // sky
  "#DD5500", // rust
  "#7777BB", // slate blue
  "#007700", // forest
  "#DD00FF", // violet
  "#FFBB00", // gold
  "#3300BB", // indigo
  "#FF99FF", // orchid
  "#00DD00", // green
  "#990033", // wine
];

/** How strong the party colors are on the board, out of 100. The rest is the dark box behind them. This is the one number to change. */
export const PARTY_STRENGTH = 50;

/** The team names' colors, bright enough to read across a room on the dark boxes. */
export const TEAM_COLORS = { red: "#FF4D4D", blue: "#5CA8FF" } as const;

/** One party color at a strength, already mixed with the dark box behind it. Mixed here and not see-through, so the pieces of a block never show where they overlap. */
export function partyColor(i: number, strength = PARTY_STRENGTH): string {
  const part = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5].map((at) => Math.round((part(PARTY_COLORS[i], at) * strength + part(BOX, at) * (100 - strength)) / 100).toString(16).padStart(2, "0")).join("")}`;
}
/** The dark box a game sits in. */
const BOX = "#151B22";
