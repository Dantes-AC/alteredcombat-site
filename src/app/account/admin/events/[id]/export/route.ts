import { currentUser } from "@/lib/portal/auth";
import { exportEvent } from "@/lib/portal/event-file";

export const dynamic = "force-dynamic";

/** Owner only: the event as a file (no people), to copy it to the live site. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me || me.role !== "owner" || me.status !== "active" || !me.totp_enabled) return new Response("Not allowed", { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const f = await exportEvent(id);
  if (!f) return new Response("Not found", { status: 404 });
  const name = f.event.title.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "event";
  return new Response(JSON.stringify(f, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}.event.json"`, "cache-control": "no-store" },
  });
}
