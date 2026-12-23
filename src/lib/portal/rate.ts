import "server-only";
import { db } from "./db";

/** Fixed-window counter. Returns true when the action is allowed. */
export async function hit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const s = await db();
  const [row] = await s<{ count: number }[]>`
    insert into portal_rate (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when portal_rate.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else portal_rate.count + 1 end,
      window_start = case when portal_rate.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else portal_rate.window_start end
    returning count`;
  return row.count <= limit;
}
