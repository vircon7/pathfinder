import fs from "node:fs";
import path from "node:path";

const SITE_HOST = "fdepathfinder.pages.dev";
const SITE_ORIGIN = `https://${SITE_HOST}`;
const INDEXNOW_KEY = "fdepathfinder2026indexnow8a4c9e1f";
const KEY_LOCATION = `${SITE_ORIGIN}/${INDEXNOW_KEY}.txt`;
const submitLive = process.argv.includes("--submit");

function extractLocUrls(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter(Boolean);
}

async function loadSitemapUrls() {
  const localSitemap = path.resolve(process.cwd(), "dist", "sitemap.xml");
  if (fs.existsSync(localSitemap)) {
    return extractLocUrls(fs.readFileSync(localSitemap, "utf8"));
  }
  const res = await fetch(`${SITE_ORIGIN}/sitemap.xml`);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${SITE_ORIGIN}/sitemap.xml: HTTP ${res.status}`);
  }
  return extractLocUrls(await res.text());
}

async function checkEndpoint(url, expectedSnippet) {
  const res = await fetch(url, {
    headers: { "User-Agent": "FDE-Pathfinder-SEO-Bot/1.0 (+https://fdepathfinder.pages.dev/)" }
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`Live check failed for ${url}: HTTP ${res.status}`);
  }
  if (expectedSnippet && !body.includes(expectedSnippet)) {
    throw new Error(`Live check failed for ${url}: missing expected content "${expectedSnippet}"`);
  }
  return { url, status: res.status, bytes: body.length };
}

async function main() {
  const sitemapUrls = await loadSitemapUrls();
  const urlList = [...new Set([...sitemapUrls, `${SITE_ORIGIN}/llms.txt`, `${SITE_ORIGIN}/llms-full.txt`])];

  console.log(`SEO/GEO Automation Audit (${urlList.length} URLs discovered)`);

  if (!submitLive) {
    console.log("Dry-run mode: pass --submit to verify live origin and notify IndexNow (Bing, ChatGPT Search, Copilot, Yandex).");
    for (const u of urlList) console.log(`  READY: ${u}`);
    return;
  }

  // 1. Verify live production endpoints before submitting to search engines
  const probes = [
    [`${SITE_ORIGIN}/robots.txt`, "sitemap-index.xml"],
    [`${SITE_ORIGIN}/sitemap-index.xml`, `${SITE_ORIGIN}/sitemap.xml`],
    [`${SITE_ORIGIN}/llms.txt`, "FDE Pathfinder"],
    [`${SITE_ORIGIN}/llms-full.txt`, "AB-100"],
    [KEY_LOCATION, INDEXNOW_KEY],
    [`${SITE_ORIGIN}/certifications/`, '"@type":"FAQPage"'],
    [`${SITE_ORIGIN}/tracks/microsoft/`, "AI-103"],
    [`${SITE_ORIGIN}/tracks/quantum-ibm-qiskit/`, "C1000-179"]
  ];

  for (const [url, snippet] of probes) {
    const info = await checkEndpoint(url, snippet);
    console.log(`  LIVE OK: ${info.url} (HTTP ${info.status}, ${info.bytes} bytes)`);
  }

  // 2. Submit URLs to IndexNow (covers Bing, Microsoft Copilot, ChatGPT Search via Bing, DuckDuckGo, Yandex)
  const payload = {
    host: SITE_HOST,
    key: INDEXNOW_KEY,
    keyLocation: KEY_LOCATION,
    urlList
  };

  const indexRes = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload)
  });

  if (!indexRes.ok && indexRes.status !== 202) {
    const errBody = await indexRes.text();
    throw new Error(`IndexNow submission failed: HTTP ${indexRes.status} — ${errBody}`);
  }

  console.log(`IndexNow ACCEPTED (HTTP ${indexRes.status}): submitted ${urlList.length} URLs for instant AI & Search indexing.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
