import fs from "node:fs";
import path from "node:path";
import { getAllTracks, getBrand, getIndustryNews } from "./content";

export interface KnowledgeDoc {
  id: string;
  kind: "track" | "module" | "certification" | "news" | "playbook" | "capstone" | "career";
  title: string;
  ecosystem: string;
  url: string;
  officialUrl?: string;
  keywords: string[];
  summary: string;
  details: string[];
}

export interface OfficialVendorSource {
  ecosystem: string;
  keywords: string[];
  portalName: string;
  url: string;
  certUrl: string;
}

export interface TrackSnapshot {
  id: string;
  slug: string;
  domain: string;
  ecosystem: string;
  title: string;
  overview: string;
  level: string;
  totalHours: number;
  moduleCount: number;
  prerequisites: string[];
  targetRoles: string[];
  stages: Array<{
    id: string;
    pillar: string;
    title: string;
    hours: number;
    modules: Array<{
      id: string;
      title: string;
      hours: number;
      provider: string;
      url: string;
      deliverable?: string;
    }>;
  }>;
  certifications: Array<{
    code: string;
    name: string;
    issuer: string;
    status: string;
    replacedBy?: string;
    prerequisites: string[];
    required: boolean;
  }>;
}

export const OFFICIAL_VENDOR_SOURCES: OfficialVendorSource[] = [
  {
    ecosystem: "Microsoft",
    keywords: ["microsoft", "azure", "copilot", "ai-103", "ai-102", "ab-100", "gh-300", "foundry"],
    portalName: "Microsoft Learn Credentials",
    url: "https://learn.microsoft.com/en-us/training/",
    certUrl: "https://learn.microsoft.com/en-us/credentials/"
  },
  {
    ecosystem: "AWS",
    keywords: ["aws", "amazon", "bedrock", "aif-c01", "mla-c01", "mla-c02", "aip-c01", "sagemaker"],
    portalName: "AWS Skill Builder & Certification",
    url: "https://skillbuilder.aws/",
    certUrl: "https://aws.amazon.com/certification/"
  },
  {
    ecosystem: "Google Cloud",
    keywords: ["google", "gcp", "vertex", "gemini", "gail", "ace", "pmle", "cloud"],
    portalName: "Google Cloud Skills Boost & Certification",
    url: "https://www.cloudskillsboost.google/",
    certUrl: "https://cloud.google.com/learn/certification"
  },
  {
    ecosystem: "Anthropic (Claude)",
    keywords: ["anthropic", "claude", "mcp", "ccar-f", "ccar-p", "cca"],
    portalName: "Anthropic Academy",
    url: "https://anthropic.skilljar.com/",
    certUrl: "https://anthropic.skilljar.com/"
  },
  {
    ecosystem: "OpenAI",
    keywords: ["openai", "chatgpt", "gpt", "codex", "evals", "academy"],
    portalName: "OpenAI Academy",
    url: "https://academy.openai.com/",
    certUrl: "https://help.openai.com/en/articles/20001270-openai-academy-courses"
  },
  {
    ecosystem: "NVIDIA",
    keywords: ["nvidia", "dli", "cuda", "nim", "nemo", "tensorrt", "nca-genl", "ncp-genl", "gpu"],
    portalName: "NVIDIA Deep Learning Institute & Certification",
    url: "https://www.nvidia.com/en-us/training/",
    certUrl: "https://www.nvidia.com/en-us/training/certification/"
  },
  {
    ecosystem: "Databricks",
    keywords: ["databricks", "lakehouse", "mlflow", "unity catalog", "dbx-genai-assoc", "dbx-context-assoc"],
    portalName: "Databricks Academy & Certification",
    url: "https://www.databricks.com/learn/training",
    certUrl: "https://www.databricks.com/learn/certification"
  },
  {
    ecosystem: "IBM Quantum & Qiskit",
    keywords: ["quantum", "ibm", "qiskit", "qubit", "c1000-179", "pqc", "qkd", "circuit"],
    portalName: "IBM Quantum Learning",
    url: "https://quantum.cloud.ibm.com/learning",
    certUrl: "https://quantum.cloud.ibm.com/learning"
  }
];

interface ParsedYamlCert {
  id?: string;
  code?: string;
  name?: string;
  issuer?: string;
  level?: string;
  status?: string;
  official_url?: string;
  replaced_by?: string;
  notes?: string;
  last_verified?: string;
}

function parseCertificationsYaml(): ParsedYamlCert[] {
  const yamlPath = path.join(process.cwd(), "content", "certifications.yaml");
  if (!fs.existsSync(yamlPath)) return [];
  const lines = fs.readFileSync(yamlPath, "utf8").split(/\r?\n/);
  const items: ParsedYamlCert[] = [];
  let current: ParsedYamlCert | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("- ")) {
      if (current) items.push(current);
      current = {};
      const rest = line.slice(2);
      const colonIdx = rest.indexOf(":");
      if (colonIdx > 0) {
        const key = rest.slice(0, colonIdx).trim();
        const val = rest.slice(colonIdx + 1).trim();
        (current as Record<string, string>)[key] = val;
      }
      continue;
    }
    if (current) {
      const colonIdx = line.indexOf(":");
      if (colonIdx > 0) {
        const key = line.slice(0, colonIdx).trim();
        const val = line.slice(colonIdx + 1).trim();
        (current as Record<string, string>)[key] = val === "null" ? "" : val;
      }
    }
  }
  if (current) items.push(current);
  return items;
}

export function buildKnowledgeIndex(): {
  brandName: string;
  generatedAt: string;
  docs: KnowledgeDoc[];
  tracks: TrackSnapshot[];
  officialSources: OfficialVendorSource[];
} {
  const brand = getBrand();
  const tracks = getAllTracks();
  const news = getIndustryNews();
  const yamlCerts = parseCertificationsYaml();
  const docs: KnowledgeDoc[] = [];
  const trackSnapshots: TrackSnapshot[] = [];

  for (const track of tracks) {
    const stageSummary = track.stages
      .map((s) => `${s.pillar} (${s.modules.reduce((sum, m) => sum + m.hours, 0)}h)`)
      .join(" -> ");
    const certCodes = track.certifications.map((c) => `${c.code} (${c.status})`).join(", ");

    trackSnapshots.push({
      id: track.id,
      slug: track.slug,
      domain: track.domain,
      ecosystem: track.ecosystem,
      title: track.title,
      overview: track.overview || "",
      level: track.level || "Structured",
      totalHours: track.totalHours,
      moduleCount: track.moduleCount,
      prerequisites: track.prerequisites || [],
      targetRoles: track.outcomes.targetRoles,
      stages: track.stages.map((s) => ({
        id: s.id,
        pillar: s.pillar,
        title: s.title,
        hours: s.modules.reduce((sum, m) => sum + m.hours, 0),
        modules: s.modules.map((m) => ({
          id: m.id,
          title: m.title,
          hours: m.hours,
          provider: m.provider,
          url: m.url,
          deliverable: m.deliverable
        }))
      })),
      certifications: track.certifications.map((c) => ({
        code: c.code,
        name: c.name,
        issuer: c.issuer,
        status: c.status,
        replacedBy: c.replacedBy,
        prerequisites: c.prerequisites || [],
        required: c.required
      }))
    });

    docs.push({
      id: `track:${track.id}`,
      kind: "track",
      title: track.title,
      ecosystem: track.ecosystem,
      url: `/tracks/${track.slug}`,
      keywords: [
        track.ecosystem,
        track.domain,
        track.slug,
        track.level || "",
        ...track.outcomes.targetRoles,
        ...track.certifications.map((c) => c.code)
      ].filter(Boolean),
      summary:
        track.overview ||
        `${track.ecosystem} (${track.domain.toUpperCase()}) learning path: ${track.totalHours}h across ${track.stages.length} stages and ${track.moduleCount} modules. Verified ${track.lastVerified}.`,
      details: [
        `Stages: ${stageSummary}`,
        `Mapped credentials: ${certCodes || "None"}`,
        `Target roles: ${track.outcomes.targetRoles.join(", ")}`,
        ...(track.prerequisites?.slice(0, 2).map((p) => `Prereq: ${p}`) || [])
      ]
    });

    for (const stage of track.stages) {
      for (const mod of stage.modules) {
        const modDetails = [
          `Stage: ${stage.title}`,
          mod.deliverable ? `Deliverable: ${mod.deliverable}` : "",
          ...(mod.units?.slice(0, 3).map((u, idx) => `Unit ${idx + 1}: ${u}`) || []),
          `Verified: ${mod.lastVerified}`
        ].filter(Boolean);

        docs.push({
          id: `mod:${mod.id}`,
          kind: "module",
          title: mod.title,
          ecosystem: track.ecosystem,
          url: `/tracks/${track.slug}#stage-${stage.id}`,
          officialUrl: mod.url,
          keywords: [
            track.ecosystem,
            stage.pillar,
            mod.provider,
            mod.id,
            mod.title,
            ...(mod.units || [])
          ],
          summary:
            mod.summary ||
            `Module in ${track.ecosystem} (${stage.pillar}): ${mod.title} — ${mod.hours}h (${mod.hourSource}) via ${mod.provider}.`,
          details: modDetails
        });
      }
    }

    for (const cert of track.certifications) {
      docs.push({
        id: `cert:${track.slug}:${cert.code}`,
        kind: "certification",
        title: `${cert.code} — ${cert.name}`,
        ecosystem: track.ecosystem,
        url: `/certifications`,
        keywords: [cert.code, cert.name, cert.issuer, cert.status, track.ecosystem, cert.replacedBy || ""].filter(Boolean),
        summary: `${cert.code} (${cert.name}) issued by ${cert.issuer} — status: ${cert.status.toUpperCase()} (${cert.required ? "Required" : "Optional"}).`,
        details: [
          cert.replacedBy ? `Replaced by: ${cert.replacedBy}` : "",
          cert.prerequisites?.length ? `Prerequisites: ${cert.prerequisites.join("; ")}` : "Prerequisites: None listed",
          `Mapped track: ${track.title} (/tracks/${track.slug})`,
          `Verified: ${cert.lastVerified}`
        ].filter(Boolean)
      });
    }
  }

  for (const yc of yamlCerts) {
    if (!yc.code) continue;
    docs.push({
      id: `yaml-cert:${yc.id || yc.code}`,
      kind: "certification",
      title: `${yc.code} — ${yc.name || yc.code}`,
      ecosystem: yc.issuer || "Vendor",
      url: "/certifications",
      officialUrl: yc.official_url || undefined,
      keywords: [yc.code, yc.name || "", yc.issuer || "", yc.level || "", yc.status || "", yc.replaced_by || ""].filter(Boolean),
      summary: `${yc.code} (${yc.name}) by ${yc.issuer} — level: ${yc.level || "n/a"}, status: ${(yc.status || "verify").toUpperCase()}.`,
      details: [
        yc.replaced_by ? `Replaced by: ${yc.replaced_by}` : "",
        yc.notes ? `Note: ${yc.notes}` : "",
        yc.last_verified ? `Verified: ${yc.last_verified}` : ""
      ].filter(Boolean)
    });
  }

  for (const item of news.items) {
    docs.push({
      id: `news:${item.id}`,
      kind: "news",
      title: item.title,
      ecosystem: item.vendor,
      url: "/news",
      officialUrl: item.sourceUrl,
      keywords: [item.vendor, item.category, item.date, item.title],
      summary: item.summary,
      details: [`Takeaway: ${item.whyItMattersForLearners}`, `Published: ${item.date}`]
    });
  }

  docs.push(
    {
      id: "playbook:fde-field",
      kind: "playbook",
      title: "FDE Field Playbook: Discovery, 2-Week POC Scoping, Live Demos & Debugging",
      ecosystem: "FDE Playbook",
      url: "/playbook",
      keywords: ["playbook", "discovery", "poc", "scoping", "2-week", "demo", "debugging", "handoff", "fde", "charter"],
      summary:
        "Standard 14-day FDE workflow: (1) Discovery & Constraint Brief, (2) 2-Week POC Charter with explicit non-goals, (3) Deterministic Live Demos & 4-Layer Client Debugging, and (4) Eval Scorecard & Production Handoff.",
      details: [
        "Isolate client failures across Identity/RBAC -> Network/Firewall/DNS -> Payload/Schema -> Model/Latency.",
        "Always lock 25+ golden test queries and explicit non-goals before coding a POC."
      ]
    },
    {
      id: "capstone:standard",
      kind: "capstone",
      title: "Capstone Project & Portfolio Standard",
      ecosystem: "FDE & Quantum Capstones",
      url: "/capstones",
      keywords: ["capstone", "portfolio", "readme", "walkthrough", "notebook", "qiskit", "project", "rubric"],
      summary:
        "Every capstone requires 4 pillars: (1) Problem & Non-Goals, (2) Architecture & Fallbacks, (3) 25+ Eval Cases + Cost/Latency telemetry, and (4) Operator Runbook + 5-minute walkthrough.",
      details: [
        "FDE capstones prove API/MCP/agent delivery with automated evals and fallback handling.",
        "Quantum capstones require a reproducible Qiskit v2.X Jupyter notebook with noise/shot-count tradeoffs."
      ]
    },
    {
      id: "career:fde-interview",
      kind: "career",
      title: "FDE Career Strategy, Hiring Bar & Interview Preparation",
      ecosystem: "Career Strategy",
      url: "/start-here",
      keywords: ["career", "interview", "job", "hire", "hiring", "salary", "switch", "beginner", "advice", "resume", "portfolio"],
      summary:
        "Top AI labs and enterprise teams hire FDEs for three rare combinations: reliable software/API engineering, structured customer discovery & 2-week POC scoping, and empirical evals + calm field debugging.",
      details: [
        "Lead interviews with one verified capstone repo showing 25+ test cases, P95 latency, and cost per 1k runs.",
        "Practice running a 10-minute mock customer discovery + live debugging walkthrough."
      ]
    }
  );

  return {
    brandName: brand.name,
    generatedAt: new Date().toISOString().slice(0, 10),
    docs,
    tracks: trackSnapshots,
    officialSources: OFFICIAL_VENDOR_SOURCES
  };
}
