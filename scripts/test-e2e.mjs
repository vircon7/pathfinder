import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd());
const distDir = path.join(root, "dist");
const errors = [];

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
    } catch (e) {
      errors.push(`${jsonRel} failed JSON.parse: ${e.message}`);
    }
  }
}

// 2. Check all expected built HTML routes exist in dist/
const expectedPages = [
  "dist/index.html",
  "dist/start-here/index.html",
  "dist/certifications/index.html",
  "dist/news/index.html",
  "dist/playbook/index.html",
  "dist/capstones/index.html",
  "dist/dashboard/index.html",
  "dist/privacy/index.html",
  "dist/tracks/microsoft/index.html",
  "dist/tracks/google-cloud/index.html",
  "dist/tracks/aws/index.html",
  "dist/tracks/anthropic-claude/index.html",
  "dist/tracks/openai/index.html",
  "dist/tracks/quantum-ibm-qiskit/index.html"
];

for (const pageRel of expectedPages) {
  const html = checkFileExists(pageRel);
  if (html && !html.includes("FDE Pathfinder")) {
    errors.push(`${pageRel} did not render brand title`);
  }
}

if (errors.length > 0) {
  console.error("E2E VERIFICATION FAILED:");
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`E2E VERIFICATION PASSED: All ${expectedPages.length} built routes, JSON feeds, and configs verified.`);