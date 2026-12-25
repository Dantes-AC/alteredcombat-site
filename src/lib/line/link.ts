import "server-only";

/**
 * The site's own address, for links that leave it, like the ones in an email.
 * A preview uses its branch's address, which always opens the newest build, never the address of the one build that sent the email.
 */
function site(): string {
  if (process.env.VERCEL_ENV === "production") return "https://www.alteredcombat.com";
  const host = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  return host ? `https://${host}` : "http://localhost:3000";
}

/** An event's live queue: the waits, joining, and someone's own spot. It holds the event's code and nothing about anyone. */
export const queueLink = (code: string) => `${site()}/play?e=${encodeURIComponent(code)}&queue=1`;
