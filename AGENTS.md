# FDE Pathfinder — Agent & Developer Instructions

## Product Scope & Domain Boundaries
- Keep Forward Deployed Engineer (FDE) tracks focused on FDE engineering, platform workflows, customer discovery, 2-week POC scoping, live demos, client debugging, and capstone proof.
- Do not mix standalone cloud security tracks or security-only certifications into FDE tracks.
- Keep Quantum Computing as its own dedicated track starting from beginner fundamentals (qubits, Qiskit circuits) through algorithms, Post-Quantum Cryptography (PQC), and a capstone notebook.
- Keep all learner features free and open-source; never add paywalls or commit secrets (`.env`) to Git.

## Quality & Verification Rules
- Write files using UTF-8 without BOM.
- After modifying `content/`, `src/`, or `scripts/`, run `node ./scripts/validate.mjs` and `npm run build` (and `node ./scripts/test-e2e.mjs` / `node ./scripts/full-audit.mjs` when available) and fix any errors before finishing.
- Keep edits focused on the requested milestone and summarize changed files clearly.