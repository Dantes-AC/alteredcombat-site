import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from "obscenity";

/** What fits a slot on the board at a size people can read from the queue. */
export const HANDLE_MAX = 12;

const swears = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

/** A few the word list doesn't have. */
const ALSO = /(dumb|jack|bad)ass|\b(nazi|hitler|kkk)/i;

/** The way it's kept: straight quotes, single spaces, and no period on the end, so it never reads like "Sam P.". */
export function tidyHandle(raw: unknown): string {
  return String(raw ?? "").normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().replace(/[ .]+$/, "");
}

/** What's wrong with a handle or nickname, or nothing. Leaving it empty is always fine. */
export function checkHandle(raw: unknown): string | undefined {
  const handle = tidyHandle(raw);
  if (!handle) return;
  if ([...handle].length > HANDLE_MAX) return `Keep it to ${HANDLE_MAX} characters so it fits on the board.`;
  if (!/^[\p{L}\p{M}\p{N} ._'!&*+#@~$-]+$/u.test(handle) || !/[\p{L}\p{N}]/u.test(handle) || /\p{M}{2}/u.test(handle)) return "Use letters, numbers, and spaces.";
  // Also read with the gaps closed up, for a word spelled out one letter at a time.
  const joined = /(^|[^\p{L}\p{N}])[\p{L}\p{N}]([^\p{L}\p{N}]+[\p{L}\p{N}]){2,}([^\p{L}\p{N}]|$)/u.test(handle) ? handle.replace(/[^\p{L}\p{N}]/gu, "") : handle;
  if (swears.hasMatch(handle) || swears.hasMatch(joined) || ALSO.test(joined)) return "That one can't go on our board. Pick another, or leave it empty.";
}
