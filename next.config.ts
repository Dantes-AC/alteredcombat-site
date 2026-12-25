import type { NextConfig } from "next";

// 301s from old Wix URLs (pre-June 2026 cutover) to their Next.js equivalents.
const legacyRedirects: Record<string, string> = {
  ...Object.fromEntries(
    [
      "phoenix", "gilbert", "scottsdale", "mesa", "chandler", "tempe",
      "peoria", "glendale", "goodyear", "buckeye", "surprise", "litchfield-park",
    ].map((city) => [`/laser-tag-${city}-arizona`, `/service-areas/${city}`]),
  ),
  "/laser-tag-tolleson-arizona": "/service-areas/avondale",
  ...Object.fromEntries(
    ["chandler", "gilbert", "buckeye", "goodyear", "mesa", "scottsdale"].map((city) => [
      `/${city}`,
      `/service-areas/${city}`,
    ]),
  ),
  "/service-area": "/service-areas",
  ...Object.fromEntries(
    [
      "/pricing", "/about-tactical-laser-tag", "/about-nerf-wars", "/about-water-wars",
      "/free-roam-vr", "/laser-tag-weapons", "/kill-streaks-team", "/utility-box", "/get-the-app",
    ].map((path) => [path, "/games"]),
  ),
  "/contact-us": "/contact",
  "/questions-about-laser-tag": "/faq",
  "/where-can-i-play": "/faq",
  "/terms-and-conditions": "/terms-of-service",
  "/terms-of-serivce": "/terms-of-service",
  "/gcs-nerf-war-event-2024": "/parties-events",
  ...Object.fromEntries(
    ["/about-us", "/copy-of-about", "/photos", "/videos", "/jobs"].map((path) => [path, "/"]),
  ),
  // Temporary: the history post may come back as a blog post.
  "/post/the-history-of-laser-tag": "/games",
  "/post/tips-and-tricks-for-nerf-gun-battles": "/games",
};

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  // Account pages carry one-time links and two-step codes: no referrer leaves them, other sites
  // can't frame them, and the browser won't guess file types.
  async headers() {
    return [
      {
        source: "/account/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
  async redirects() {
    return Object.entries(legacyRedirects).map(([source, destination]) => ({
      source,
      destination,
      statusCode: 301 as const,
    }));
  },
};

export default nextConfig;
