import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/t/", "/account", "/api/"],
      },
    ],
    sitemap: "https://www.alteredcombat.com/sitemap.xml",
  };
}
