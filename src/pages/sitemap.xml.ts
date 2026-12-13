import type { APIRoute } from "astro";
import { getAllTracks, getIndustryNews } from "../lib/content";

const SITE_URL = "https://fdepathfinder.pages.dev";

interface SitemapEntry {
  loc: string;
  lastmod: string;
  changefreq: string;
  priority: string;
}

export const GET: APIRoute = () => {
  const tracks = getAllTracks();
  const news = getIndustryNews();
  const latestTrackDate = tracks
    .map((t) => t.lastVerified)
    .sort()
    .reverse()[0] || "2026-12-13";
  const latestNewsDate = news.lastUpdated || latestTrackDate;

  const staticRoutes: SitemapEntry[] = [
    { loc: `${SITE_URL}/`, lastmod: latestTrackDate, changefreq: "weekly", priority: "1.0" },
    { loc: `${SITE_URL}/start-here/`, lastmod: latestTrackDate, changefreq: "weekly", priority: "0.9" },
    { loc: `${SITE_URL}/certifications/`, lastmod: latestTrackDate, changefreq: "weekly", priority: "0.95" },
    { loc: `${SITE_URL}/playbook/`, lastmod: latestTrackDate, changefreq: "monthly", priority: "0.85" },
    { loc: `${SITE_URL}/capstones/`, lastmod: latestTrackDate, changefreq: "monthly", priority: "0.85" },
    { loc: `${SITE_URL}/news/`, lastmod: latestNewsDate, changefreq: "weekly", priority: "0.8" },
    { loc: `${SITE_URL}/dashboard/`, lastmod: latestTrackDate, changefreq: "weekly", priority: "0.7" },
    { loc: `${SITE_URL}/privacy/`, lastmod: latestTrackDate, changefreq: "monthly", priority: "0.5" }
  ];

  const trackRoutes: SitemapEntry[] = tracks.map((t) => ({
    loc: `${SITE_URL}/tracks/${t.slug}/`,
    lastmod: t.lastVerified || latestTrackDate,
    changefreq: "weekly",
    priority: "0.9"
  }));

  const entries = [...staticRoutes, ...trackRoutes];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(
      (u) =>
        `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    ),
    "</urlset>"
  ].join("\n");

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8"
    }
  });
};
