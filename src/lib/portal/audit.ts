import "server-only";
import { db } from "./db";
import { clientIp } from "./request";

export async function audit(actor: string | null, action: string, detail: Record<string, unknown> = {}) {
  const s = await db();
  const ip = await clientIp().catch(() => "");
  await s`insert into portal_audit (actor, action, detail, ip) values (${actor}, ${action}, ${s.json(detail as never)}, ${ip})`;
}
