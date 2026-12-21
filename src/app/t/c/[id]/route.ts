import { classify, record, safeId } from "@/lib/track";

export const dynamic = "force-dynamic";

const ALLOWED = new Set(["alteredcombat.com", "www.alteredcombat.com"]);

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id: raw } = await ctx.params;
  const id = safeId(raw);
  const target = new URL(req.url).searchParams.get("u") ?? "";
  let dest = "https://www.alteredcombat.com/";
  try {
    const u = new URL(target);
    if (u.protocol === "https:" && ALLOWED.has(u.hostname)) dest = u.toString();
  } catch {}
  if (id) {
    const ua = req.headers.get("user-agent") ?? "";
    await record({
      id,
      type: "click",
      ts: new Date().toISOString(),
      url: dest,
      ua: ua.slice(0, 200),
      country: req.headers.get("x-vercel-ip-country") ?? undefined,
      proxy: classify(ua),
    });
  }
  return Response.redirect(dest, 302);
}
