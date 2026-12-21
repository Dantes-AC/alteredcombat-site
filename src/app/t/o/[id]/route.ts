import { classify, record, safeId } from "@/lib/track";

export const dynamic = "force-dynamic";

// 1x1 transparent GIF
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id: raw } = await ctx.params;
  const id = safeId(raw.replace(/\.gif$/i, ""));
  if (id) {
    const ua = req.headers.get("user-agent") ?? "";
    await record({
      id,
      type: "open",
      ts: new Date().toISOString(),
      ua: ua.slice(0, 200),
      country: req.headers.get("x-vercel-ip-country") ?? undefined,
      proxy: classify(ua),
    });
  }
  return new Response(GIF, {
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      "Content-Length": String(GIF.length),
    },
  });
}
