import "server-only";
import { db } from "./db";
import type { Tx } from "./shifts";

/**
 * Whether this person sees an event: every active crew member does, except during a head start, when only the
 * people picked for it (and anyone already on its shifts) do until it opens to everyone. The owner sees every event.
 * Whether the event is published is checked by the caller.
 */
export async function canSee(eventId: string, userId: string, tx?: Tx): Promise<boolean> {
  const q = (tx ?? (await db())) as Tx;
  const [r] = await q<{ ok: boolean }[]>`select portal_sees_event(${eventId}, ${userId}) as ok`;
  return Boolean(r?.ok);
}
