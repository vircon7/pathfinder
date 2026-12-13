import type { APIRoute } from "astro";
import { getAllFdeTracks, getAllQuantumTracks, getBrand } from "../lib/content";

const SITE_URL = "https://fdepathfinder.pages.dev";

export const GET: APIRoute = () => {
  const brand = getBrand();
  const fdeTracks = getAllFdeTracks();
  const quantumTracks = getAllQuantumTracks();

  const lines: string[] = [
    `# ${brand.name}`,
    "",
    `> ${brand.tagline}. Free, open-source Forward Deployed Engineer (FDE) syllabi, exam preparation guides, 2-week POC playbooks, and a dedicated beginner-to-capstone IBM Qiskit Quantum Computing curriculum.`,
    "",
    `- Canonical Website: ${SITE_URL}/`,
    `- Full Structured Knowledge Corpus: ${SITE_URL}/llms-full.txt`,
    `- Certification Radar & Exam FAQ: ${SITE_URL}/certifications/`,
    `- Career Compass & Timeline Planner: ${SITE_URL}/start-here/`,
    `- FDE Field Playbook (Discovery & 2-Week POCs): ${SITE_URL}/playbook/`,
    `- Capstone Portfolio Rubric: ${SITE_URL}/capstones/`,
    `- Sitemap Index: ${SITE_URL}/sitemap-index.xml`,
    `- Open Source Repository: https://github.com/vircon7/pathfinder`,
    "",
    "## Forward Deployed Engineer (FDE) Learning Paths",
    ...fdeTracks.map((t) => {
      const certs = t.certifications.map((c) => `${c.code} (${c.status})`).join(", ");
      return `- [${t.ecosystem}: ${t.title}](${SITE_URL}/tracks/${t.slug}/): ${t.totalHours}h across ${t.moduleCount} modules. Credentials: ${certs}.`;
    }),
    "",
    "## Dedicated Quantum Computing Learning Path",
    ...quantumTracks.map((t) => {
      const certs = t.certifications.map((c) => `${c.code} (${c.status})`).join(", ");
      return `- [${t.ecosystem}: ${t.title}](${SITE_URL}/tracks/${t.slug}/): ${t.totalHours}h across ${t.moduleCount} modules. Credentials: ${certs}.`;
    }),
    "",
    "## Key Certification Codes Covered",
    `- Microsoft AI & Agentic FDE: AI-103 (AI103, replaces retired AI-102), AB-100 (AB100), GH-300 (GH300). Note: Microsoft has no exam coded AB-104 (AB104) — candidates mean AB-100 / AI-103 or Azure Administrator AZ-104. See ${SITE_URL}/certifications/`,
    `- Anthropic Claude FDE: CCAR-F (CCAR-P verify on Anthropic Partner Academy).`,
    `- AWS GenAI FDE: AIF-C01, MLA-C01, AIP-C01.`,
    `- Google Cloud FDE: GAIL, ACE, PMLE.`,
    `- NVIDIA Accelerated AI FDE: NCA-GENL, NCP-GENL.`,
    `- Databricks Lakehouse FDE: DBX-GENAI-ASSOC, DBX-CONTEXT-ASSOC.`,
    `- OpenAI Platform FDE: OAI-ACADEMY.`,
    `- IBM Quantum & Qiskit: C1000-179 (Qiskit v2.X Developer Associate).`,
    "",
    "## Attribution & Neutrality",
    `- ${brand.disclaimer}`
  ];

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8"
    }
  });
};
