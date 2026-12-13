import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd());
const report = {
  inventory: [],
  bomFiles: [],
  functional: { passed: [], failed: [] },
  uiAndUserJourneys: { passed: [], failed: [] },
  strategicConsulting: { findings: [], warnings: [] }
};

function walkFiles(dirRel) {
  const fullDir = path.join(root, dirRel);
  if (!fs.existsSync(fullDir)) return;
  const entries = fs.readdirSync(fullDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".astro" || entry.name === ".git") {
      continue;
    }
    const rel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      walkFiles(rel);
    } else {
      const buf = fs.readFileSync(path.join(root, rel));
      const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
      if (hasBom) report.bomFiles.push(rel);
      report.inventory.push({ path: rel, bytes: buf.length, hasBom });
    }
  }
}

for (const top of ["brand.config.json", "package.json", "astro.config.mjs", "content", "src", "scripts", "supabase", ".github"]) {
  const full = path.join(root, top);
  if (!fs.existsSync(full)) continue;
  if (fs.statSync(full).isDirectory()) {
    walkFiles(top);
  } else {
    const buf = fs.readFileSync(full);
    const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
    if (hasBom) report.bomFiles.push(top);
    report.inventory.push({ path: top, bytes: buf.length, hasBom });
  }
}

// ---------------------------------------------------------------------------
// 1. FUNCTIONAL & DATA INTEGRITY TESTS
// ---------------------------------------------------------------------------
const brandPath = path.join(root, "brand.config.json");
let brand = null;
if (!fs.existsSync(brandPath)) {
  report.functional.failed.push("brand.config.json is missing");
} else {
  try {
    brand = JSON.parse(fs.readFileSync(brandPath, "utf8"));
    report.functional.passed.push(`brand.config.json parsed (${brand.name})`);
  } catch (e) {
    report.functional.failed.push(`brand.config.json invalid JSON: ${e.message}`);
  }
}

const tracks = [];
const seenIds = new Set();
const seenSlugs = new Set();

for (const domain of ["fde", "quantum"]) {
  const domDir = path.join(root, "content", domain);
  if (!fs.existsSync(domDir)) {
    report.functional.failed.push(`Missing content domain folder: content/${domain}`);
    continue;
  }
  const files = fs.readdirSync(domDir).filter((f) => f.endsWith(".json")).sort();
  for (const file of files) {
    const rel = `content/${domain}/${file}`;
    const raw = JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
    const slug = domain === "fde" ? file.replace(/\.json$/, "") : `${domain}-${file.replace(/\.json$/, "")}`;

    if (seenIds.has(raw.id)) report.functional.failed.push(`Duplicate track id "${raw.id}" in ${rel}`);
    else seenIds.add(raw.id);

    if (seenSlugs.has(slug)) report.functional.failed.push(`Duplicate track slug "${slug}" in ${rel}`);
    else seenSlugs.add(slug);

    let computedHours = 0;
    let moduleCount = 0;
    for (const stage of raw.stages || []) {
      for (const mod of stage.modules || []) {
        if (typeof mod.hours !== "number" || mod.hours < 0 || Number.isNaN(mod.hours)) {
          report.functional.failed.push(`Invalid hours in ${rel} -> ${mod.id}`);
        } else {
          computedHours += mod.hours;
          moduleCount += 1;
        }
        try {
          const parsedUrl = new URL(mod.url);
          if (!["http:", "https:"].includes(parsedUrl.protocol)) {
            report.functional.failed.push(`Non-HTTP URL in ${rel} -> ${mod.id}: ${mod.url}`);
          }
        } catch {
          report.functional.failed.push(`Malformed URL in ${rel} -> ${mod.id}: ${mod.url}`);
        }
      }
    }

    for (const cert of raw.certifications || []) {
      if (cert.status === "retired" && (!cert.replacedBy || !cert.replacedBy.trim())) {
        report.functional.failed.push(`Retired cert ${cert.code} in ${rel} lacks replacedBy`);
      }
    }

    tracks.push({ rel, slug, raw, computedHours, moduleCount });
    report.functional.passed.push(`${rel} -> /tracks/${slug} (${moduleCount} modules, ${computedHours}h computed)`);
  }
}

const newsPath = path.join(root, "content", "news", "latest.json");
if (!fs.existsSync(newsPath)) {
  report.functional.failed.push("content/news/latest.json missing");
} else {
  const news = JSON.parse(fs.readFileSync(newsPath, "utf8"));
  if (!Array.isArray(news.items) || news.items.length === 0) {
    report.functional.failed.push("content/news/latest.json has no items");
  } else {
    report.functional.passed.push(`content/news/latest.json valid (${news.items.length} news items)`);
  }
}

// ---------------------------------------------------------------------------
// 2. USER JOURNEY & UI OUTPUT TESTS (BUILT DIST/)
// ---------------------------------------------------------------------------
const requiredRoutes = [
  "dist/index.html",
  "dist/start-here/index.html",
  "dist/certifications/index.html",
  "dist/news/index.html",
  "dist/playbook/index.html",
  "dist/capstones/index.html",
  "dist/dashboard/index.html",
  "dist/privacy/index.html",
  "dist/admin/index.html",
  "dist/chat-index.json",
  ...tracks.map((t) => `dist/tracks/${t.slug}/index.html`)
];

const distHtmlByRoute = {};
for (const routeRel of requiredRoutes) {
  const full = path.join(root, routeRel);
  if (!fs.existsSync(full)) {
    report.uiAndUserJourneys.failed.push(`Missing built output: ${routeRel}`);
  } else if (routeRel.endsWith(".json")) {
    JSON.parse(fs.readFileSync(full, "utf8"));
    report.uiAndUserJourneys.passed.push(`${routeRel} valid JSON`);
  } else {
    const html = fs.readFileSync(full, "utf8");
    distHtmlByRoute[routeRel] = html;
    if (!html.includes("<nav") || !html.includes("<footer")) {
      report.uiAndUserJourneys.failed.push(`${routeRel} missing <nav> or <footer> landmark`);
    } else {
      report.uiAndUserJourneys.passed.push(`${routeRel} rendered with nav & footer`);
    }
  }
}

const dashHtml = distHtmlByRoute["dist/dashboard/index.html"] || "";
for (const provider of ["google", "github", "azure", "linkedin_oidc"]) {
  if (!dashHtml.includes(`data-provider="${provider}"`)) {
    report.uiAndUserJourneys.failed.push(`Dashboard missing OAuth provider button: ${provider}`);
  }
}
if (dashHtml.includes('data-provider="google"') && dashHtml.includes('data-provider="linkedin_oidc"')) {
  report.uiAndUserJourneys.passed.push("Dashboard exposes Google, GitHub, Microsoft (azure), and LinkedIn OAuth controls");
}

const certsHtml = distHtmlByRoute["dist/certifications/index.html"] || "";
if (!certsHtml.includes("cert-progress-select") || !certsHtml.includes("filter-status")) {
  report.uiAndUserJourneys.failed.push("/certifications missing status filter or personal cert tracker select");
} else {
  report.uiAndUserJourneys.passed.push("/certifications includes ecosystem/status filters and personal tracker");
}

const startHtml = distHtmlByRoute["dist/start-here/index.html"] || "";
if (!startHtml.includes("bg-select") || !startHtml.includes("track-select") || !startHtml.includes("pace-input")) {
  report.uiAndUserJourneys.failed.push("/start-here missing background, track, or weekly pace controls");
} else {
  report.uiAndUserJourneys.passed.push("/start-here Career Compass controls verified");
}

// ---------------------------------------------------------------------------
// 3. STRATEGIC CONSULTING & CLAIM-ACCURACY AUDIT
// ---------------------------------------------------------------------------
if (brand) {
  const disc = (brand.disclaimer || "").toLowerCase();
  if (!disc.includes("not affiliated") && !disc.includes("community-curated")) {
    report.strategicConsulting.warnings.push(
      "Brand disclaimer should explicitly state community curation and non-affiliation with vendors."
    );
  } else {
    report.strategicConsulting.findings.push(
      "Neutrality positioning verified: disclaimer frames paths as community-curated rather than official company FDE programs."
    );
  }
}

for (const t of tracks) {
  const pillars = (t.raw.stages || []).map((s) => String(s.pillar || "").toLowerCase());
  const hasFieldPillar = pillars.some((p) => p.includes("field") || p.includes("discovery") || p.includes("scoping") || p.includes("delivery"));
  const hasCapstone = (t.raw.stages || []).some((s) => String(s.id || "").includes("capstone")) ||
    Boolean(t.raw.outcomes?.capstoneChecklist?.length);

  if (t.raw.domain === "fde" && !hasFieldPillar) {
    report.strategicConsulting.warnings.push(
      `${t.rel}: FDE track lacks an explicit customer discovery / scoping / field-execution stage.`
    );
  }
  if (!hasCapstone) {
    report.strategicConsulting.warnings.push(`${t.rel}: Missing capstone project checklist/stage for portfolio proof.`);
  }

  for (const stage of t.raw.stages || []) {
    for (const mod of stage.modules || []) {
      if (mod.hourSource === "official" && (!mod.url || mod.url.endsWith("/"))) {
        report.strategicConsulting.warnings.push(
          `${t.rel} -> ${mod.id}: hourSource is "official" but URL points to a broad portal root (${mod.url}); link the specific learning path/course page.`
        );
      }
    }
  }

  const verifyCerts = (t.raw.certifications || []).filter((c) => c.status === "verify");
  if (verifyCerts.length > 0) {
    report.strategicConsulting.warnings.push(
      `${t.rel}: ${verifyCerts.length} credential(s) marked status="verify" (${verifyCerts.map((c) => c.code).join(", ")}) — confirm official exam code, prerequisites, and pricing before promoting as exam-ready.`
    );
  }
}

report.strategicConsulting.findings.push(
  "Strategic note on vendor claims: Major cloud/AI vendors hire for Forward Deployed Engineer / Applied AI roles with distinct bar criteria, rather than offering a single standardized 'official FDE certification' with fixed hours."
);

// ---------------------------------------------------------------------------
// PRINT AUDIT REPORT
// ---------------------------------------------------------------------------
console.log("=== FDE PATHFINDER: REVERSE-ENGINEERING & FULL AUDIT REPORT ===");
console.log(`Files inventoried: ${report.inventory.length} | UTF-8 BOM files: ${report.bomFiles.length}`);
if (report.bomFiles.length > 0) {
  console.log("  BOM detected in:", report.bomFiles.join(", "));
}

console.log(`\n[1] Functional & Data Tests: ${report.functional.passed.length} passed, ${report.functional.failed.length} failed`);
report.functional.passed.forEach((m) => console.log(`  PASS: ${m}`));
report.functional.failed.forEach((m) => console.log(`  FAIL: ${m}`));

console.log(`\n[2] User Journey & Built UI Tests: ${report.uiAndUserJourneys.passed.length} passed, ${report.uiAndUserJourneys.failed.length} failed`);
report.uiAndUserJourneys.passed.forEach((m) => console.log(`  PASS: ${m}`));
report.uiAndUserJourneys.failed.forEach((m) => console.log(`  FAIL: ${m}`));

console.log(`\n[3] Strategic Consulting & Claim Audit: ${report.strategicConsulting.findings.length} findings, ${report.strategicConsulting.warnings.length} warnings`);
report.strategicConsulting.findings.forEach((m) => console.log(`  NOTE: ${m}`));
report.strategicConsulting.warnings.forEach((m) => console.log(`  WARN: ${m}`));

const hardFailures =
  report.bomFiles.length +
  report.functional.failed.length +
  report.uiAndUserJourneys.failed.length;

if (hardFailures > 0) {
  process.exit(1);
}