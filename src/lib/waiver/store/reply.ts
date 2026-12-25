/** Private files: never kept by a browser, a proxy, or a search engine. */
export function privateFile(body: BodyInit, type: string, name: string, open = false): Response {
  const plain = name.normalize("NFKD").replace(/[^\x20-\x7e]|["\\]/g, "");
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${open ? "inline" : "attachment"}; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
