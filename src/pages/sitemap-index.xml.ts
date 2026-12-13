import type { APIRoute } from "astro";
import { getAllTracks } from "../lib/content";

const SITE_URL = "https://fdepathfinder.pages.dev";

export const GET: APIRoute = () => {
  const tracks = getAllTracks();
  const latestMod =
    tracks
      .map((t) => t.lastVerified)
      .sort()
      .reverse()[0] || "2026-12-13";

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    "  <sitemap>",
    `    <loc>${SITE_URL}/sitemap.xml</loc>`,
    `    <lastmod>${latestMod}</lastmod>`,
    "  </sitemap>",
    "</sitemapindex>"
  ].join("\n");

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8"
    }
  });
};
