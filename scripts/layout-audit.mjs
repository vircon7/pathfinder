import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const root = path.resolve(process.cwd());
const distDir = path.join(root, "dist");

const browserPaths = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
];
const browserExe = browserPaths.find((p) => fs.existsSync(p));
if (!browserExe) {
  console.error("No Edge/Chrome executable found for layout audit.");
  process.exit(1);
}

const trackSlugs = [];
for (const domain of ["fde", "quantum"]) {
  const domDir = path.join(root, "content", domain);
  if (!fs.existsSync(domDir)) continue;
  for (const file of fs.readdirSync(domDir).filter((f) => f.endsWith(".json")).sort()) {
    const base = file.replace(/\.json$/, "");
    trackSlugs.push(domain === "fde" ? base : `${domain}-${base}`);
  }
}

const routes = [
  "/",
  "/start-here/",
  "/certifications/",
  "/news/",
  "/playbook/",
  "/capstones/",
  "/dashboard/",
  "/privacy/",
  "/admin/",
  ...trackSlugs.map((s) => `/tracks/${s}/`)
];

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function resolveDistPath(urlPath) {
  const clean = urlPath.split("?")[0].split("#")[0];
  if (clean === "/") return path.join(distDir, "index.html");
  const candidate = path.join(distDir, clean.replace(/^\/+/, ""));
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  const idx = path.join(candidate, "index.html");
  if (fs.existsSync(idx) && fs.statSync(idx).isFile()) return idx;
  return null;
}

const server = http.createServer((req, res) => {
  const fp = resolveDistPath(req.url || "/");
  if (!fp) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "Content-Type": mimeTypes[path.extname(fp)] || "application/octet-stream" });
  fs.createReadStream(fp).pipe(res);
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), "fde-layout-"));

const browser = spawn(
  browserExe,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--remote-debugging-port=0",
    `--user-data-dir=${tmpProfile}`,
    "about:blank"
  ],
  { stdio: ["ignore", "pipe", "pipe"] }
);

const wsUrl = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Timed out waiting for CDP DevTools URL")), 15000);
  const onData = (chunk) => {
    const text = chunk.toString();
    const m = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) {
      clearTimeout(timer);
      resolve(m[1]);
    }
  };
  browser.stderr.on("data", onData);
  browser.stdout.on("data", onData);
});

const browserPort = new URL(wsUrl).port;
const targetsRes = await fetch(`http://127.0.0.1:${browserPort}/json/list`);
const targets = await targetsRes.json();
const pageTarget = targets.find((t) => t.type === "page") || targets[0];

const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));

let msgId = 1;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data.toString());
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  }
});

function cdp(method, params = {}) {
  const id = msgId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await cdp("Page.enable");
await cdp("Runtime.enable");

const viewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 820, height: 900 },
  { name: "mobile", width: 375, height: 812 }
];

const failures = [];
let checksPassed = 0;

try {
  for (const vp of viewports) {
    await cdp("Emulation.setDeviceMetricsOverride", {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: 1,
      mobile: vp.width < 600
    });

    for (const route of routes) {
      await cdp("Page.navigate", { url: `${baseUrl}${route}` });
      await new Promise((r) => setTimeout(r, 250));

      const evalRes = await cdp("Runtime.evaluate", {
        returnByValue: true,
        expression: `(() => {
          const issues = [];
          const adminWs = document.getElementById("admin-workspace");
          if (adminWs) {
            adminWs.hidden = false;
            adminWs.style.display = "grid";
          }

          const docW = document.documentElement.scrollWidth;
          const winW = window.innerWidth;
          if (docW > winW + 1) {
            issues.push("Horizontal overflow: scrollWidth=" + docW + " > innerWidth=" + winW);
          }

          // Check sibling card overlap inside every .bento-grid
          for (const grid of document.querySelectorAll(".bento-grid")) {
            const kids = Array.from(grid.children).filter(el => el.offsetParent !== null);
            for (let i = 0; i < kids.length; i++) {
              const a = kids[i].getBoundingClientRect();
              for (let j = i + 1; j < kids.length; j++) {
                const b = kids[j].getBoundingClientRect();
                const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                if (overlapX > 2 && overlapY > 2) {
                  issues.push("Overlapping grid cards: " + kids[i].tagName + " and " + kids[j].tagName);
                }
              }
            }
          }

          // Check form controls, tables, and pre blocks stay inside their parent bento card
          for (const card of document.querySelectorAll(".bento-card, .bento-card-static")) {
            if (card.offsetParent === null) continue;
            const cr = card.getBoundingClientRect();
            for (const el of card.querySelectorAll("select, input, textarea, pre, .learn-table-wrap")) {
              if (el.offsetParent === null) continue;
              const er = el.getBoundingClientRect();
              if (er.right > cr.right + 2 || er.left < cr.left - 2) {
                issues.push(el.tagName + "#" + (el.id || "") + " overflows parent card (el.right=" + Math.round(er.right) + ", card.right=" + Math.round(cr.right) + ")");
              }
            }
          }

          return { issues, docW, winW };
        })()`
      });

      const { issues } = evalRes.result.value;
      if (issues.length > 0) {
        for (const iss of issues) {
          failures.push(`[${vp.name} ${vp.width}px] ${route}: ${iss}`);
        }
      } else {
        checksPassed += 1;
      }
    }
  }
} finally {
  ws.close();
  browser.kill();
  server.close();
  try {
    fs.rmSync(tmpProfile, { recursive: true, force: true });
  } catch {}
}

if (failures.length > 0) {
  console.error(`LAYOUT AUDIT FAILED (${failures.length} issue(s)):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log(`LAYOUT AUDIT PASSED: ${checksPassed} viewport-route checks (${routes.length} routes x ${viewports.length} viewports) with 0 overflows and 0 card overlaps.`);
