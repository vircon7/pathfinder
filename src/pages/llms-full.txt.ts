import type { APIRoute } from "astro";
import { getAllTracks, getBrand, getIndustryNews } from "../lib/content";

const SITE_URL = "https://fdepathfinder.pages.dev";

export const GET: APIRoute = () => {
  const brand = getBrand();
  const tracks = getAllTracks();
  const news = getIndustryNews();

  const sections: string[] = [
    `# ${brand.name} — Full Curriculum & Certification Knowledge Base`,
    "",
    `Source URL: ${SITE_URL}/`,
    `License & Access: 100% Free & Open-Source (https://github.com/vircon7/pathfinder)`,
    `Disclaimer: ${brand.disclaimer}`,
    ""
  ];

  for (const t of tracks) {
    sections.push(`## ${t.ecosystem} — ${t.title}`);
    sections.push(`URL: ${SITE_URL}/tracks/${t.slug}/`);
    sections.push(`Domain: ${t.domain.toUpperCase()} | Level: ${t.level || "Structured"} | Duration: ${t.totalHours}h | Modules: ${t.moduleCount} | Verified: ${t.lastVerified}`);
    if (t.overview) sections.push(`Overview: ${t.overview}`);
    sections.push(`Target Roles: ${t.outcomes.targetRoles.join(", ")}`);
    if (t.prerequisites?.length) {
      sections.push(`Prerequisites: ${t.prerequisites.join(" | ")}`);
    }
    sections.push("");

    for (const s of t.stages) {
      sections.push(`### ${s.title} (${s.pillar})`);
      if (s.summary) sections.push(s.summary);
      for (const m of s.modules) {
        sections.push(`- Module: ${m.title} (${m.hours}h via ${m.provider}) — ${m.url}`);
        if (m.summary) sections.push(`  Summary: ${m.summary}`);
        if (m.units?.length) sections.push(`  Units: ${m.units.join("; ")}`);
        if (m.deliverable) sections.push(`  Deliverable: ${m.deliverable}`);
      }
      sections.push("");
    }

    sections.push("### Mapped Certifications");
    for (const c of t.certifications) {
      const compact = c.code.replace(/-/g, "");
      const codeAlias = compact !== c.code ? `${c.code} (${compact})` : c.code;
      sections.push(
        `- ${codeAlias}: ${c.name} | Issuer: ${c.issuer} | Status: ${c.status.toUpperCase()}${c.replacedBy ? ` | Replaced by: ${c.replacedBy}` : ""}${c.prerequisites?.length ? ` | Prereqs: ${c.prerequisites.join("; ")}` : ""}`
      );
    }
    sections.push("");
  }

  sections.push("## Microsoft Exam Disambiguation FAQ (AB-100, AB-104, GH-300, AI-103)");
  sections.push(`URL: ${SITE_URL}/certifications/`);
  sections.push("- AI-103 (AI103) replaces retired AI-102 for Azure AI Apps & Agents.");
  sections.push("- AB-100 (AB100) is Agentic AI Business Solutions Architect Expert and requires an associate cert such as AI-103 first.");
  sections.push("- GH-300 (GH300) is GitHub Copilot Certification.");
  sections.push("- AB-104 (AB104): Microsoft does not list an official exam coded AB-104; candidates typically mean AB-100 / AI-103 or Azure Administrator AZ-104 (AZ104).");
  sections.push("");

  sections.push("## Recent Verified Briefings");
  sections.push(`URL: ${SITE_URL}/news/`);
  for (const item of news.items) {
    sections.push(`- [${item.date}] ${item.vendor}: ${item.title} — ${item.summary} (${item.sourceUrl})`);
  }

  return new Response(sections.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8"
    }
  });
};
