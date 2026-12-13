# FDE Pathfinder

![Astro 5.0](https://img.shields.io/badge/Astro-5.0-BC52EE?logo=astro&logoColor=white)
![Cloudflare Pages](https://img.shields.io/badge/Cloudflare%20Pages-Live-F38020?logo=cloudflare&logoColor=white)
![Tracks: 8 Ecosystems](https://img.shields.io/badge/Tracks-8%20Ecosystems-0071E3)
![License: MIT](https://img.shields.io/badge/License-MIT-10B981)

**Live Platform:** https://fdepathfinder.pages.dev/

Open-source, 100% free learning hub curating structured **Forward Deployed Engineer (FDE)** roadmaps, platform workflows, customer discovery & 2-week POC playbooks, certification readiness, and a dedicated **Quantum Computing** curriculum.

---

## Platform Overview

- **Forward Deployed Engineer (FDE) Tracks:** Curated engineering, RAG/agent orchestration, evals, 2-week POC scoping, live demo reliability, and client debugging paths across **Anthropic (Claude)**, **AWS**, **Databricks**, **Google Cloud**, **Microsoft**, **NVIDIA**, and **OpenAI**.
- **Dedicated Quantum Computing Track:** Structured separately from beginner qubit/circuit fundamentals and **IBM Qiskit v2.X** through core algorithms, Post-Quantum Cryptography (PQC), and a reproducible Jupyter notebook capstone.
- **Certification Radar & Exam Prep (`/certifications/`):** Tracks live status, prerequisites, and replacement paths—including Microsoft **`AI-103`** (replacing retired `AI-102`), **`AB-100`** (`AB100`), **`GH-300`** (`GH300`), and **`AB-104`** / `AB104` disambiguation (`AB-100` / `AI-103` / `AZ-104`), plus **`CCAR-F`**, **`AIF-C01`**, **`AIP-C01`**, **`GAIL`**, **`PMLE`**, **`NCA-GENL`**, **`NCP-GENL`**, **`DBX-GENAI-ASSOC`**, and IBM Qiskit **`C1000-179`**.
- **PathGuide AI & Progress Sync:** Built-in curriculum & career guide grounded in internal track data and official vendor portals, paired with local-first progress storage and optional Supabase OAuth sync.

---

## Curated Learning Tracks (`content/`)

All module counts and study hours are validated automatically from the JSON files in `content/fde/` and `content/quantum/` (`node ./scripts/validate.mjs`):

| Domain | Ecosystem | Syllabus Path | Source JSON | Modules | Total Hours | Key Mapped Credentials |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| FDE | **Anthropic (Claude)** | `/tracks/anthropic-claude/` | `content/fde/anthropic-claude.json` | 4 | 60h | `CCAR-F`, `CCAR-P` (verify) |
| FDE | **AWS** | `/tracks/aws/` | `content/fde/aws.json` | 4 | 73h | `AIF-C01`, `MLA-C01`, `AIP-C01` |
| FDE | **Databricks** | `/tracks/databricks/` | `content/fde/databricks.json` | 4 | 66h | `DBX-GENAI-ASSOC`, `DBX-CONTEXT-ASSOC` |
| FDE | **Google Cloud** | `/tracks/google-cloud/` | `content/fde/google-cloud.json` | 4 | 70h | `GAIL`, `ACE`, `PMLE` |
| FDE | **Microsoft** | `/tracks/microsoft/` | `content/fde/microsoft.json` | 7 | 98h | `AI-103`, `GH-300`, `AB-100` (`AI-102` retired) |
| FDE | **NVIDIA** | `/tracks/nvidia/` | `content/fde/nvidia.json` | 4 | 72h | `NCA-GENL`, `NCP-GENL` |
| FDE | **OpenAI** | `/tracks/openai/` | `content/fde/openai.json` | 4 | 58h | `OAI-ACADEMY`, `OAI-CERT-VERIFY` (verify) |
| Quantum | **IBM Quantum & Qiskit** | `/tracks/quantum-ibm-qiskit/` | `content/quantum/ibm-qiskit.json` | 5 | 70h | `C1000-179` |
| **Total** | **8 Ecosystems** | — | — | **36** | **567h** | **19 Mapped Credentials** |

---

## Local Development

```powershell
# 1. Install dependencies
npm install

# 2. Validate all content schemas, hours, and dates
node ./scripts/validate.mjs

# 3. Start local dev server
npm run dev

# 4. Production static build (writes to dist/)
npm run build

# 5. Optional E2E, full audit, and headless layout verification
node ./scripts/test-e2e.mjs
node ./scripts/full-audit.mjs
node ./scripts/layout-audit.mjs
```

---

## Contributing

1. Read `AGENTS.md` before modifying `content/`, `src/`, or `scripts/`.
2. Keep FDE tracks focused on FDE platform engineering, discovery, POC scoping, and delivery—never mix standalone cloud security tracks into FDE paths, and keep Quantum Computing in `content/quantum/`.
3. Save all edited files as **UTF-8 without BOM** and never commit secrets or `.env` files.
4. Run `node ./scripts/validate.mjs` and `npm run build` (plus `node ./scripts/test-e2e.mjs` / `node ./scripts/full-audit.mjs`) and resolve all errors before submitting a PR.

> Community-curated open-source hub. Not affiliated with or endorsed by Microsoft, Google, AWS, Anthropic, OpenAI, NVIDIA, Databricks, or IBM. Verify exam codes, prerequisites, and hours on official vendor portals.
