import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const root = path.resolve(process.cwd());
const distDir = path.join(root, "dist");
const errors = [];
const passed = [];

function checkFileExists(relPath) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    errors.push(`Missing required file: ${relPath}`);
    return null;
  }
  return fs.readFileSync(full, "utf8");
}

// 1. Check brand config & news feed JSON (no BOM)
for (const jsonRel of ["brand.config.json", "content/news/latest.json"]) {
  const raw = checkFileExists(jsonRel);
  if (raw) {
    if (raw.charCodeAt(0) === 0xfeff) {
      errors.push(`${jsonRel} contains a UTF-8 BOM`);
    }
    try {
      JSON.parse(raw);
      passed.push(`JSON valid: ${jsonRel}`);
    } catch (e) {
      errors.push(`${jsonRel} failed JSON.parse: ${e.message}`);
    }
  }
}

// 2. Discover all expected routes dynamically from content/ + core pages
const trackSlugs = [];
for (const domain of ["fde", "quantum"]) {
  const domDir = path.join(root, "content", domain);
  if (!fs.existsSync(domDir)) continue;
  for (const file of fs.readdirSync(domDir).filter((f) => f.endsWith(".json")).sort()) {
    const base = file.replace(/\.json$/, "");
    trackSlugs.push(domain === "fde" ? base : `${domain}-${base}`);
  }
}

const expectedRoutes = [
  "/",
  "/start-here",
  "/certifications",
  "/news",
  "/playbook",
  "/capstones",
  "/dashboard",
  "/privacy",
  "/admin",
  ...trackSlugs.map((slug) => `/tracks/${slug}`)
];

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

function resolveDistPath(urlPath) {
  const clean = urlPath.split("?")[0].split("#")[0];
  if (clean === "/") return path.join(distDir, "index.html");
  const candidate = path.join(distDir, clean.replace(/^\/+/, ""));
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  const indexCandidate = path.join(candidate, "index.html");
  if (fs.existsSync(indexCandidate) && fs.statSync(indexCandidate).isFile()) return indexCandidate;
  return null;
}

const server = http.createServer((req, res) => {
  const filePath = resolveDistPath(req.url || "/");
  if (!filePath) {
    res.writeHead(404);
    res.end("Not Found");
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": mimeTypes[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const baseUrl = `http://127.0.0.1:${address.port}`;

const htmlByRoute = {};
const internalLinksToVerify = new Set();
const jsAssetsToVerify = new Set();

function assertIncludes(route, html, needle, label) {
  if (!html.includes(needle)) {
    errors.push(`${route} missing ${label || needle}`);
  }
}

try {
  // 3. Fetch every route over HTTP and validate structure, internal links, and assets
  for (const route of expectedRoutes) {
    const res = await fetch(`${baseUrl}${route}`);
    if (res.status !== 200) {
      errors.push(`HTTP ${res.status} for route ${route}`);
      continue;
    }
    const html = await res.text();
    htmlByRoute[route] = html;

    assertIncludes(route, html, "FDE Pathfinder", "brand title");
    assertIncludes(route, html, '<meta name="description"', "meta description");
    assertIncludes(route, html, '<link rel="canonical"', "canonical link");
    assertIncludes(route, html, '<meta property="og:title"', "Open Graph title");
    assertIncludes(route, html, '<meta name="twitter:card"', "Twitter card");
    assertIncludes(route, html, "<nav", "navigation landmark");
    assertIncludes(route, html, "<footer", "footer landmark");
    assertIncludes(route, html, 'id="theme-toggle"', "theme toggle button");
    if (route !== "/admin") {
      assertIncludes(route, html, 'id="chat-launcher-btn"', "PathGuide chat widget");
    }

    for (const match of html.matchAll(/href="(\/[^"#?]*)(?:[#?][^"]*)?"/g)) {
      internalLinksToVerify.add(match[1] || "/");
    }
    for (const match of html.matchAll(/src="(\/_astro\/[^"]+)"/g)) {
      jsAssetsToVerify.add(match[1]);
    }
    for (const match of html.matchAll(/<script(?![^>]*type="application\/(?:ld\+)?json")([^>]*)>/gi)) {
      const attrs = match[1] || "";
      if (!/\bsrc="/i.test(attrs)) {
        errors.push(`${route} contains an inline executable <script> tag (violates strict script-src 'self' CSP)`);
      }
    }
    for (const match of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/gi)) {
      if (!/rel="[^"]*noopener[^"]*"/i.test(match[0])) {
        errors.push(`${route} has target="_blank" link missing rel="noopener": ${match[0].slice(0, 80)}`);
      }
    }
    passed.push(`HTTP 200 & landmarks verified: ${route}`);
  }

  for (const href of internalLinksToVerify) {
    const res = await fetch(`${baseUrl}${href}`);
    if (res.status !== 200) {
      errors.push(`Broken internal link ${href} -> HTTP ${res.status}`);
    }
  }
  passed.push(`Verified ${internalLinksToVerify.size} unique internal links resolve HTTP 200`);

  for (const asset of jsAssetsToVerify) {
    const res = await fetch(`${baseUrl}${asset}`);
    const body = await res.text();
    if (res.status !== 200 || body.trim().length === 0) {
      errors.push(`Broken or empty JS bundle ${asset} -> HTTP ${res.status}`);
    }
  }
  passed.push(`Verified ${jsAssetsToVerify.size} built client JS bundles load HTTP 200`);

  // 4. Page-specific functional DOM & content checks
  const home = htmlByRoute["/"] || "";
  assertIncludes("/", home, 'id="spot-bar"', "#spot-bar");
  assertIncludes("/", home, 'id="spot-stage-grid"', "#spot-stage-grid");
  assertIncludes("/", home, 'id="path-search"', "#path-search");
  assertIncludes("/", home, 'id="fde-section"', "#fde-section");
  assertIncludes("/", home, 'id="quantum-section"', "#quantum-section");
  assertIncludes("/", home, "NVIDIA", "NVIDIA track");
  assertIncludes("/", home, "Databricks", "Databricks track");

  const compass = htmlByRoute["/start-here"] || "";
  assertIncludes("/start-here", compass, 'id="bg-select"', "#bg-select");
  assertIncludes("/start-here", compass, 'id="track-select"', "#track-select");
  assertIncludes("/start-here", compass, 'id="pace-input"', "#pace-input");
  assertIncludes("/start-here", compass, 'id="rec-text"', "#rec-text");
  assertIncludes("/start-here", compass, 'id="rec-link"', "#rec-link");

  const certs = htmlByRoute["/certifications"] || "";
  assertIncludes("/certifications", certs, 'id="filter-eco"', "#filter-eco");
  assertIncludes("/certifications", certs, 'id="filter-status"', "#filter-status");
  assertIncludes("/certifications", certs, 'id="cert-search"', "#cert-search");
  assertIncludes("/certifications", certs, "cert-progress-select", ".cert-progress-select");
  assertIncludes("/certifications", certs, '"@type":"FAQPage"', "FAQPage JSON-LD schema");
  for (const code of ["FDE", "Forward Deployed Engineer", "AI-103", "AB-100", "AB100", "AB-104", "AB104", "GH-300", "GH300", "Qiskit", "AIF-C01", "MLA-C01", "AIP-C01", "GAIL", "ACE", "PMLE", "CCAR-F", "NCA-GENL", "NCP-GENL", "DBX-GENAI-ASSOC", "C1000-179"]) {
    assertIncludes("/certifications", certs, code, `certification/keyword ${code}`);
  }

  const robotsRes = await fetch(`${baseUrl}/robots.txt`);
  const robotsTxt = await robotsRes.text();
  if (robotsRes.status !== 200 || !robotsTxt.includes("Sitemap: https://fdepathfinder.pages.dev/sitemap-index.xml") || !robotsTxt.includes("Disallow: /admin/")) {
    errors.push("/robots.txt missing expected Sitemap (sitemap-index.xml) or Disallow directives");
  } else {
    passed.push("Verified /robots.txt points to https://fdepathfinder.pages.dev/sitemap-index.xml and disallows /admin/");
  }

  const smIndexRes = await fetch(`${baseUrl}/sitemap-index.xml`);
  const smIndexXml = await smIndexRes.text();
  if (smIndexRes.status !== 200 || !smIndexXml.includes("https://fdepathfinder.pages.dev/sitemap.xml")) {
    errors.push("/sitemap-index.xml missing https://fdepathfinder.pages.dev/sitemap.xml");
  } else {
    passed.push("Verified /sitemap-index.xml resolves HTTP 200 and references /sitemap.xml");
  }

  for (const [txtPath, needle] of [
    ["/llms.txt", "IBM Quantum"],
    ["/llms-full.txt", "AB-100"],
    ["/fdepathfinder2026indexnow8a4c9e1f.txt", "fdepathfinder2026indexnow8a4c9e1f"]
  ]) {
    const r = await fetch(`${baseUrl}${txtPath}`);
    const t = await r.text();
    if (r.status !== 200 || !t.includes(needle)) {
      errors.push(`${txtPath} failed HTTP 200 or missing "${needle}"`);
    }
  }
  passed.push("Verified AI-era GEO files (/llms.txt, /llms-full.txt) and IndexNow key file");

  const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
  const sitemapXml = await sitemapRes.text();
  if (
    sitemapRes.status !== 200 ||
    !sitemapXml.includes("https://fdepathfinder.pages.dev/certifications/") ||
    !sitemapXml.includes("https://fdepathfinder.pages.dev/tracks/microsoft/") ||
    sitemapXml.includes("/admin")
  ) {
    errors.push("/sitemap.xml missing expected routes or leaks /admin");
  } else {
    passed.push("Verified /sitemap.xml includes public & track URLs on https://fdepathfinder.pages.dev without /admin");
  }

  for (const seoRoute of ["/", "/certifications", ...trackSlugs.map((s) => `/tracks/${s}`)]) {
    const h = htmlByRoute[seoRoute] || "";
    const titleMatch = h.match(/<title>([^<]+)<\/title>/i);
    const descMatch = h.match(/<meta name="description" content="([^"]+)"/i);
    const titleText = (titleMatch?.[1] || "").replace(/&amp;|&#38;/g, "&");
    const descText = (descMatch?.[1] || "").replace(/&amp;|&#38;/g, "&");
    if (!titleText || titleText.length >= 60) {
      errors.push(`${seoRoute} <title> must be under 60 chars, got ${titleText.length}: "${titleText}"`);
    }
    if (!descText || descText.length < 140 || descText.length > 155) {
      errors.push(`${seoRoute} meta description must be 140-155 chars, got ${descText.length}: "${descText}"`);
    }
  }
  assertIncludes("/", home, '"@type":"ItemList"', "Home ItemList JSON-LD");
  assertIncludes("/tracks/microsoft", htmlByRoute["/tracks/microsoft"] || "", '"@type":"Course"', "Track Course JSON-LD");

  const news = htmlByRoute["/news"] || "";
  assertIncludes("/news", news, 'id="news-cat-filter"', "#news-cat-filter");
  assertIncludes("/news", news, "news-card", ".news-card");

  const playbook = htmlByRoute["/playbook"] || "";
  assertIncludes("/playbook", playbook, "Customer Discovery", "Customer Discovery section");
  assertIncludes("/playbook", playbook, "2-Week Proof of Concept", "2-Week POC Scoping section");
  assertIncludes("/playbook", playbook, "Live Demos", "Live Demos section");

  const capstones = htmlByRoute["/capstones"] || "";
  assertIncludes("/capstones", capstones, "Problem &amp; Scope", "Problem & Scope card");
  assertIncludes("/capstones", capstones, "Quantum Computing Notebook Proof", "Quantum Capstone card");
  assertIncludes("/capstones", capstones, "Starter README Template", "Starter README Template");

  const dashboard = htmlByRoute["/dashboard"] || "";
  assertIncludes("/dashboard", dashboard, 'id="weekly-hrs"', "#weekly-hrs");
  assertIncludes("/dashboard", dashboard, 'id="overall-ring"', "#overall-ring");
  assertIncludes("/dashboard", dashboard, 'id="milestone-text"', "#milestone-text");
  assertIncludes("/dashboard", dashboard, 'id="copy-milestone-btn"', "#copy-milestone-btn");
  assertIncludes("/dashboard", dashboard, 'id="email-magic-form"', "#email-magic-form");
  for (const provider of ["google", "azure", "linkedin_oidc", "github"]) {
    assertIncludes("/dashboard", dashboard, `data-provider="${provider}"`, `OAuth button ${provider}`);
  }
  assertIncludes("/dashboard", dashboard, 'id="project-form"', "Capstone project submission form");
  assertIncludes("/dashboard", dashboard, 'id="help-form"', "Mentor help request form");
  assertIncludes("/dashboard", dashboard, 'id="feedback-form"', "Course feedback & rating form");
  assertIncludes("/dashboard", dashboard, 'id="fb-rating"', "Course feedback star rating selector");
  assertIncludes("/", home, 'id="chat-feedback-panel"', "PathGuide inline feedback form");

  const adminHtml = htmlByRoute["/admin"] || "";
  if (home.includes('href="/admin"')) {
    errors.push("Public home page should not expose /admin link in public footer");
  }
  if (adminHtml.includes('id="chat-launcher-btn"')) {
    errors.push("/admin must be isolated and should not mount public learner chat widget");
  }
  assertIncludes("/admin", adminHtml, 'content="noindex, nofollow"', "noindex meta tag");
  assertIncludes("/admin", adminHtml, 'id="admin-signin-card"', "Admin sign-in gate");
  assertIncludes("/admin", adminHtml, 'id="admin-mfa-gate"', "Admin TOTP MFA gate");
  assertIncludes("/admin", adminHtml, 'id="admin-totp-enroll"', "Admin TOTP enrollment UI");
  assertIncludes("/admin", adminHtml, 'id="admin-totp-verify"', "Admin TOTP challenge UI");
  assertIncludes("/admin", adminHtml, 'id="admin-workspace"', "Admin workspace");
  assertIncludes("/admin", adminHtml, 'id="exec-trend-chart"', "Executive 14-day trend chart");
  assertIncludes("/admin", adminHtml, 'id="exec-funnel-bars"', "Executive conversion funnel");
  assertIncludes("/admin", adminHtml, 'id="admin-audit-tbody"', "Admin security audit table");
  assertIncludes("/admin", adminHtml, 'id="admin-roster-tbody"', "Admin learner roster");
  assertIncludes("/admin", adminHtml, 'id="admin-help-list"', "Admin help queue");
  assertIncludes("/admin", adminHtml, 'id="admin-projects-list"', "Admin projects review");
  assertIncludes("/admin", adminHtml, 'id="admin-top-clicks"', "Admin top site clicks breakdown");
  assertIncludes("/admin", adminHtml, 'id="admin-feedback-list"', "Admin learner feedback inbox");
  assertIncludes("/admin", adminHtml, 'id="kpi-clicks"', "Admin clicks KPI");
  assertIncludes("/admin", adminHtml, 'id="kpi-rating"', "Admin Coursera/Udemy rating KPI");

  const chatRes = await fetch(`${baseUrl}/chat-index.json`);
  if (chatRes.status !== 200) {
    errors.push(`/chat-index.json returned HTTP ${chatRes.status}`);
  } else {
    const chatData = await chatRes.json();
    if (!Array.isArray(chatData.docs) || chatData.docs.length < 20 || !Array.isArray(chatData.officialSources)) {
      errors.push("/chat-index.json missing expected docs or officialSources");
    } else {
      passed.push(`Verified /chat-index.json (${chatData.docs.length} docs, ${chatData.officialSources.length} official vendor portals)`);
    }
  }

  const privacy = htmlByRoute["/privacy"] || "";
  assertIncludes("/privacy", privacy, "Local-First Progress", "Local-First Progress card");
  assertIncludes("/privacy", privacy, "Non-Affiliated Open Hub", "Non-Affiliated card");

  for (const slug of trackSlugs) {
    const route = `/tracks/${slug}`;
    const html = htmlByRoute[route] || "";
    assertIncludes(route, html, "mod-check", ".mod-check");
    assertIncludes(route, html, 'id="progress-bar"', "#progress-bar");
    assertIncludes(route, html, 'id="progress-label"', "#progress-label");
    assertIncludes(route, html, 'id="next-up-cta"', "#next-up-cta");
    assertIncludes(route, html, 'id="oauth-panel"', "#oauth-panel");
    assertIncludes(route, html, 'id="certifications-section"', "#certifications-section");
    assertIncludes(route, html, 'id="outcomes-section"', "#outcomes-section");
  }

  const msHtml = htmlByRoute["/tracks/microsoft"] || "";
  for (const code of ["AI-103", "AB-100", "GH-300", "AI-102"]) {
    assertIncludes("/tracks/microsoft", msHtml, code, `Microsoft cert ${code}`);
  }

  const headersRaw = checkFileExists("dist/_headers");
  if (!headersRaw) {
    errors.push("Missing dist/_headers security header configuration");
  } else {
    if (!headersRaw.includes("script-src 'self'") || headersRaw.includes("'unsafe-inline'") && headersRaw.split("script-src")[1]?.split(";")[0]?.includes("'unsafe-inline'")) {
      errors.push("dist/_headers CSP must enforce strict script-src 'self' without unsafe-inline");
    }
    if (!headersRaw.includes("X-Frame-Options: DENY") || !headersRaw.includes("X-Content-Type-Options: nosniff") || !headersRaw.includes("Cache-Control: no-store")) {
      errors.push("dist/_headers missing X-Frame-Options, nosniff, or /admin/* no-store");
    }
    passed.push("Verified dist/_headers enforces strict CSP (script-src 'self'), DENY framing, nosniff, and /admin no-store");
  }

  passed.push("Verified page-specific controls, auth options, and track certifications across all routes");
} finally {
  server.close();
}

if (errors.length > 0) {
  console.error("E2E VERIFICATION FAILED:");
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`E2E VERIFICATION PASSED (${passed.length} checks, ${expectedRoutes.length} routes):`);
for (const msg of passed) console.log(`  PASS: ${msg}`);
