import "server-only";
import { db } from "./db";
import type { Tx } from "./shifts";

/** Crew see an event only when they're invited to it. The owner sees every event. */
export async function isInvited(eventId: string, userId: string, tx?: Tx): Promise<boolean> {
  const q = (tx ?? (await db())) as Tx;
  const r = await q`select 1 from portal_event_invites where event_id = ${eventId} and user_id = ${userId}`;
  return r.length > 0;
}

/** Adds people to an event's crew. Returns the ones who weren't on it before. */
export async function addToEvent(eventId: string, userIds: string[], by: string | null, tx?: Tx): Promise<string[]> {
  if (!userIds.length) return [];
  const q = (tx ?? (await db())) as Tx;
  const rows = await q<{ user_id: string }[]>`
    insert into portal_event_invites (event_id, user_id, invited_by)
    select ${eventId}, u.id, ${by} from portal_users u where u.id::text in ${q(userIds)} and u.status = 'active' and u.role in ('staff','owner')
    on conflict do nothing returning user_id`;
  return rows.map((r) => r.user_id);
}
