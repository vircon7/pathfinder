import type { LearnerCertStage } from "./supabaseClient";
import type { KnowledgeDoc, OfficialVendorSource, TrackSnapshot } from "./chatKnowledge";

export interface ChatIndexData {
  docs: KnowledgeDoc[];
  tracks?: TrackSnapshot[];
  officialSources: OfficialVendorSource[];
}

export interface PathGuideSection {
  heading: string;
  bullets: string[];
}

export interface PathGuideReply {
  sourceTier: "personal_db" | "internal" | "official_fallback";
  badge: string;
  executiveAnswer: string;
  sections: PathGuideSection[];
  watchout?: string;
  followUps: string[];
  links: Array<{ label: string; href: string; external?: boolean }>;
  primaryDocId?: string;
}

export interface LearnerSnapshotInput {
  completedIds: string[];
  weeklyHours: number;
  certMap: Record<string, LearnerCertStage>;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function scoreDoc(doc: KnowledgeDoc, query: string, tokens: string[]): number {
  const qLower = query.toLowerCase();
  const haystack = [doc.title, doc.ecosystem, doc.summary, ...doc.keywords, ...doc.details].join(" ").toLowerCase();
  let score = 0;

  const codeMatches =
    qLower.match(/\b[a-z]{2,4}-\d{2,4}[a-z]?|\b(?:nca|ncp|dbx|ccar|gail|pmle|ace)[a-z0-9-]*\b/gi) || [];
  for (const code of codeMatches) {
    if (doc.keywords.some((k) => k.toLowerCase() === code) || doc.title.toLowerCase().includes(code)) {
      score += 30;
    }
  }

  if (haystack.includes(qLower) && qLower.length > 4) score += 14;

  for (const tok of tokens) {
    if (doc.ecosystem.toLowerCase().includes(tok)) score += 7;
    if (doc.title.toLowerCase().includes(tok)) score += 6;
    if (doc.keywords.some((k) => k.toLowerCase().includes(tok))) score += 4.5;
    else if (haystack.includes(tok)) score += 1.5;
  }

  if (doc.kind === "track") score += 2.5;
  if (doc.kind === "certification" && (qLower.includes("cert") || qLower.includes("exam") || codeMatches.length > 0)) {
    score += 4;
  }
  return score;
}

function matchTrackEntities(qLower: string, tracks: TrackSnapshot[]): TrackSnapshot[] {
  const aliasMap: Array<{ slug: string; terms: string[] }> = [
    { slug: "microsoft", terms: ["microsoft", "azure", "foundry", "ai-103", "ai-102", "ab-100", "gh-300", "copilot"] },
    { slug: "anthropic-claude", terms: ["anthropic", "claude", "mcp", "ccar"] },
    { slug: "openai", terms: ["openai", "chatgpt", "codex", "oai-"] },
    { slug: "nvidia", terms: ["nvidia", "nim", "nemo", "tensorrt", "cuda", "nca-genl", "ncp-genl", "gpu"] },
    { slug: "aws", terms: ["aws", "amazon", "bedrock", "aif-c01", "mla-c01", "aip-c01"] },
    { slug: "google-cloud", terms: ["google", "gcp", "vertex", "gemini", "gail", "pmle", "ace"] },
    { slug: "databricks", terms: ["databricks", "lakehouse", "mlflow", "unity catalog", "dbx-"] },
    { slug: "quantum-ibm-qiskit", terms: ["quantum", "ibm", "qiskit", "qubit", "c1000-179", "pqc", "qkd"] }
  ];

  const matched: TrackSnapshot[] = [];
  for (const entry of aliasMap) {
    if (entry.terms.some((t) => qLower.includes(t))) {
      const tr = tracks.find((item) => item.slug === entry.slug);
      if (tr) matched.push(tr);
    }
  }
  return matched;
}

function buildPersonalizedResponse(idx: ChatIndexData, learner: LearnerSnapshotInput): PathGuideReply {
  const tracks = idx.tracks || [];
  const doneSet = new Set(learner.completedIds);
  const pace = Math.max(1, learner.weeklyHours || 8);
  const certEntries = Object.entries(learner.certMap).filter(([, st]) => st && st !== "none");

  const activeTracks = tracks
    .map((t) => {
      const allMods = t.stages.flatMap((s) => s.modules);
      const doneMods = allMods.filter((m) => doneSet.has(m.id));
      const remainingHrs = allMods.filter((m) => !doneSet.has(m.id)).reduce((sum, m) => sum + m.hours, 0);
      const nextMod = allMods.find((m) => !doneSet.has(m.id));
      return {
        track: t,
        doneCount: doneMods.length,
        totalCount: allMods.length,
        remainingHrs,
        nextMod
      };
    })
    .filter((item) => item.doneCount > 0)
    .sort((a, b) => b.doneCount / b.totalCount - a.doneCount / a.totalCount);

  if (doneSet.size === 0 && certEntries.length === 0) {
    return {
      sourceTier: "personal_db",
      badge: "PATHGUIDE ARCHITECT · WORKSPACE & STUDY PLAN",
      executiveAnswer: `You haven't checked off any modules yet, and your study pace is set to ${pace}h/week. Choosing one focused track rather than studying multiple vendors simultaneously will get you interview-ready fastest.`,
      sections: [
        {
          heading: "Recommended Fast-Start Sequence",
          bullets: [
            "Open the Career Compass (/start-here) to pick 1 primary ecosystem (Microsoft, Anthropic, AWS, NVIDIA, OpenAI, Google Cloud, Databricks, or Quantum).",
            `At ${pace}h/week, an average 60–73h FDE path finishes in ~${Math.ceil(66 / pace)} weeks including your capstone prototype.`,
            "Complete Stage 1–2 labs and pass 1 associate credential before booking any expert exam."
          ]
        },
        {
          heading: "High-Signal Ecosystem Shortcuts",
          bullets: [
            "Enterprise Azure / Copilot: Microsoft FDE (AI-103 -> GH-300 -> AB-100)",
            "Agentic APIs & MCP: Anthropic Claude FDE (60h) or OpenAI FDE (58h)",
            "GPU Inference & Self-Hosted LLMs: NVIDIA FDE (NCA-GENL -> NCP-GENL)",
            "Beginner Quantum Computing: IBM Qiskit Path (70h, zero prior physics required)"
          ]
        }
      ],
      watchout: "Progress saves locally in your browser immediately and syncs across devices once you sign in on the Dashboard.",
      followUps: [
        "Compare Microsoft vs Anthropic FDE",
        "How do I become an FDE in 8 weeks?",
        "Which certifications have prerequisites?"
      ],
      links: [
        { label: "Open Career Compass", href: "/start-here" },
        { label: "Open Dashboard", href: "/dashboard" },
        { label: "Certification Radar", href: "/certifications" }
      ]
    };
  }

  const focus = activeTracks[0];
  const remainingWeeks = focus ? Math.ceil(focus.remainingHrs / pace) : 0;

  return {
    sourceTier: "personal_db",
    badge: "PATHGUIDE ARCHITECT · PERSONALIZED TELEMETRY",
    executiveAnswer: focus
      ? `You have completed ${doneSet.size} module(s) overall. Your lead path is ${focus.track.ecosystem} (${focus.doneCount}/${focus.totalCount} modules done, ${focus.remainingHrs}h remaining — ~${remainingWeeks} week(s) at ${pace}h/week).`
      : `You have logged ${certEntries.length} certification status(es) at a ${pace}h/week study cadence.`,
    sections: [
      {
        heading: "Highest-Leverage Next Step",
        bullets: [
          focus?.nextMod
            ? `Finish "${focus.nextMod.title}" (${focus.nextMod.hours}h) next to keep momentum on ${focus.track.ecosystem}.`
            : "Every module in your active track is complete — finalize your 5-minute capstone walkthrough and log the repo URL on your Dashboard.",
          activeTracks.length > 1
            ? `Active parallel tracks: ${activeTracks.map((a) => `${a.track.ecosystem} (${a.doneCount}/${a.totalCount})`).join(", ")}.`
            : "Stay locked onto 1 track until your capstone repository has 25+ automated eval cases.",
          certEntries.length > 0
            ? `Logged credentials: ${certEntries.map(([c, st]) => `${c} (${st})`).join(", ")}.`
            : "Log target certification stages on Certification Radar so your milestone timeline tracks exam dates."
        ]
      }
    ],
    watchout: focus
      ? `Make sure your ${focus.track.ecosystem} capstone includes an eval suite, fallback handling, and P95 latency/cost notes before submitting on the Dashboard.`
      : undefined,
    followUps: [
      focus ? `Review ${focus.track.ecosystem} certification prerequisites` : "How should I structure my capstone?",
      "What should my 2-week POC showcase include?",
      "How do I prepare for FDE interviews?"
    ],
    links: [
      ...(focus ? [{ label: `Resume ${focus.track.ecosystem}`, href: `/tracks/${focus.track.slug}` }] : []),
      { label: "Open Dashboard", href: "/dashboard" },
      { label: "Certification Radar", href: "/certifications" }
    ]
  };
}

function buildComparisonResponse(matched: TrackSnapshot[], pace: number): PathGuideReply {
  const [a, b] = matched;
  return {
    sourceTier: "internal",
    badge: `PATHGUIDE ARCHITECT · ${a.ecosystem.toUpperCase()} VS ${b.ecosystem.toUpperCase()}`,
    executiveAnswer: `Choose ${a.ecosystem} (${a.totalHours}h) if your target teams standardize on ${a.targetRoles[0] || a.ecosystem} workflows; choose ${b.ecosystem} (${b.totalHours}h) when your customers prioritize ${b.overview.split("—")[0]?.trim() || b.ecosystem}. Both teach core FDE discovery, 2-week POC scoping, and production handoff.`,
    sections: [
      {
        heading: `${a.ecosystem} (${a.totalHours}h · ~${Math.ceil(a.totalHours / pace)} wks @ ${pace}h/wk)`,
        bullets: [
          `Focus: ${a.overview || a.title}`,
          `Credentials: ${a.certifications.map((c) => `${c.code} (${c.status})`).join(", ")}`,
          `Target roles: ${a.targetRoles.join(", ")}`
        ]
      },
      {
        heading: `${b.ecosystem} (${b.totalHours}h · ~${Math.ceil(b.totalHours / pace)} wks @ ${pace}h/wk)`,
        bullets: [
          `Focus: ${b.overview || b.title}`,
          `Credentials: ${b.certifications.map((c) => `${c.code} (${c.status})`).join(", ")}`,
          `Target roles: ${b.targetRoles.join(", ")}`
        ]
      },
      {
        heading: "Decision Heuristic",
        bullets: [
          "Notice that Stage 3 (Discovery, 2-Week POCs, Debugging) and Stage 4 (Eval-backed Capstone) transfer 100% between platforms.",
          "Pick whichever cloud or model stack appears most in your target geography or current employer, finish 1 capstone cleanly, and only then cross-train."
        ]
      }
    ],
    followUps: [
      `Break down ${a.ecosystem} certifications and prerequisites`,
      `Break down ${b.ecosystem} certifications and prerequisites`,
      "How do I structure an FDE capstone?"
    ],
    links: [
      { label: `Open ${a.ecosystem}`, href: `/tracks/${a.slug}` },
      { label: `Open ${b.ecosystem}`, href: `/tracks/${b.slug}` },
      { label: "Certification Radar", href: "/certifications" }
    ],
    primaryDocId: `track:${a.id}`
  };
}

function buildTrackArchitectureResponse(track: TrackSnapshot, pace: number, official?: OfficialVendorSource): PathGuideReply {
  const weeks = Math.ceil(track.totalHours / Math.max(1, pace));
  const activeCerts = track.certifications.filter((c) => c.status === "active");
  const cautionCerts = track.certifications.filter((c) => c.status !== "active" || c.prerequisites.length > 0);

  return {
    sourceTier: "internal",
    badge: `PATHGUIDE ARCHITECT · ${track.ecosystem.toUpperCase()} ROADMAP`,
    executiveAnswer: `${track.title} requires ~${track.totalHours}h across ${track.stages.length} stages (${track.moduleCount} modules) — roughly ${weeks} week(s) at ${pace}h/week. ${track.overview}`,
    sections: [
      {
        heading: "Structured Stage Progression",
        bullets: track.stages.map(
          (s, i) => `Stage ${i + 1} — ${s.pillar} (${s.hours}h): ${s.modules.map((m) => m.title).join("; ")}`
        )
      },
      {
        heading: "Credential & Outcome Alignment",
        bullets: [
          activeCerts.length > 0
            ? `Active credentials: ${activeCerts.map((c) => `${c.code} (${c.name})`).join(" · ")}`
            : "Completion focuses on verifiable portfolio labs & official portal badges.",
          `Target roles: ${track.targetRoles.join(" · ")}`,
          track.prerequisites.length > 0 ? `Prerequisites: ${track.prerequisites[0]}` : "Open to motivated beginners."
        ]
      }
    ],
    watchout:
      cautionCerts.length > 0
        ? cautionCerts
            .map((c) =>
              c.status === "retired"
                ? `${c.code} is RETIRED — take ${c.replacedBy} instead.`
                : c.status === "verify"
                ? `${c.code} status is VERIFY — confirm live scheduling on the official vendor portal.`
                : `${c.code} note: ${c.prerequisites.join("; ")}`
            )
            .join(" ")
        : undefined,
    followUps: [
      `What order should I take ${track.ecosystem} certs?`,
      `What capstone should I build for ${track.ecosystem}?`,
      "What is my current learning progress?"
    ],
    links: [
      { label: `Open ${track.ecosystem} Track`, href: `/tracks/${track.slug}` },
      ...(official ? [{ label: official.portalName, href: official.certUrl, external: true }] : []),
      { label: "Estimate Weeks in Compass", href: "/start-here" }
    ],
    primaryDocId: `track:${track.id}`
  };
}

function buildCareerPlaybookResponse(qLower: string, docs: KnowledgeDoc[]): PathGuideReply {
  const isCapstone = /\b(capstone|portfolio|project|readme|eval|benchmark)\b/i.test(qLower);
  const isDebug = /\b(debug|troubleshoot|firewall|rbac|demo|client)\b/i.test(qLower);

  return {
    sourceTier: "internal",
    badge: "PATHGUIDE ARCHITECT · CAREER & FIELD STRATEGY",
    executiveAnswer: isCapstone
      ? "Top AI engineering teams evaluate FDE portfolios on real-world reliability rather than flashy wrappers: ship 1 vertical-slice prototype with 25+ golden eval cases, explicit schema fallbacks, P95 latency & cost/1k metrics, and a crisp 5-minute walkthrough."
      : isDebug
      ? "When a live customer integration breaks in front of stakeholders, isolate systematically across 4 layers in order: (1) Identity & RBAC tokens, (2) Network/VPC/Proxy/DNS egress, (3) Payload schema & MIME validation, and (4) Model grounding, rate limits, and latency."
      : "To break into Forward Deployed Engineering (at Microsoft, Anthropic, OpenAI, NVIDIA, AWS, Google Cloud, or Databricks), pair strong Python/API fundamentals with 2-week POC scoping discipline, automated eval harnesses, and calm live-demo execution.",
    sections: [
      {
        heading: "What Differentiates Top-5% FDE Candidates",
        bullets: [
          "Scoping discipline: defining Day-10 acceptance criteria AND explicit non-goals upfront in a 1-page POC Charter.",
          "Empirical rigor: shipping a 25+ test eval suite measuring groundedness, schema compliance, and cost per 1,000 requests.",
          "Production readiness: maintaining deterministic demo fixtures and troubleshooting customer RBAC/proxy boundaries calmly."
        ]
      },
      {
        heading: "Recommended Immediate Next Moves",
        bullets: [
          "Read the 14-Day Engagement Blueprint & Charter Template on the FDE Field Playbook (/playbook).",
          "Use the Executive-Ready Capstone README format (/capstones) and submit your repo on the Learner Dashboard.",
          "Verify your primary ecosystem credential chain on Certification Radar (/certifications) before interviews."
        ]
      }
    ],
    followUps: [
      "Compare Microsoft vs Anthropic FDE",
      "How do I start Quantum Computing?",
      "What is my current learning progress?"
    ],
    links: [
      { label: "Open FDE Field Playbook", href: "/playbook" },
      { label: "View Capstone Standard", href: "/capstones" },
      { label: "Career Compass", href: "/start-here" }
    ],
    primaryDocId: docs.find((d) => d.id === "career:fde-interview")?.id
  };
}

export function synthesizePathGuideReply(
  question: string,
  idx: ChatIndexData,
  learner: LearnerSnapshotInput
): PathGuideReply | null {
  const qLower = question.toLowerCase().trim();
  const tracks = idx.tracks || [];
  const pace = Math.max(1, learner.weeklyHours || 8);

  // 1. Personal DB / Progress questions
  if (
    /\b(my progress|my status|my hours|what next|next step|next module|how many modules|completed|am i ready|my cert)\b/i.test(
      qLower
    )
  ) {
    return buildPersonalizedResponse(idx, learner);
  }

  // 2. Ecosystem matching (handles single ecosystem or multi-ecosystem comparison)
  const matchedTracks = matchTrackEntities(qLower, tracks);
  if (matchedTracks.length >= 2 && /\b(vs|versus|compare|difference|better|between|or)\b/i.test(qLower)) {
    return buildComparisonResponse(matchedTracks.slice(0, 2), pace);
  }

  // 3. Direct Cert / Exam Code inquiry
  const codeMatches =
    qLower.match(/\b[a-z]{2,4}-\d{2,4}[a-z]?|\b(?:nca|ncp|dbx|ccar|gail|pmle|ace)[a-z0-9-]*\b/gi) || [];
  if (codeMatches.length > 0) {
    const certDocs = idx.docs.filter(
      (d) =>
        d.kind === "certification" &&
        codeMatches.some(
          (code) => d.title.toLowerCase().includes(code) || d.keywords.some((k) => k.toLowerCase() === code)
        )
    );
    if (certDocs.length > 0) {
      const primary = certDocs[0];
      const relatedTrack = matchedTracks[0] || tracks.find((t) => primary.details.some((d) => d.includes(`/tracks/${t.slug}`)));
      const official = idx.officialSources.find((s) =>
        relatedTrack ? s.ecosystem === relatedTrack.ecosystem : s.keywords.some((kw) => qLower.includes(kw))
      );

      const hasRetired = certDocs.some((c) => c.summary.includes("RETIRED"));
      const hasVerify = certDocs.some((c) => c.summary.includes("VERIFY"));

      return {
        sourceTier: "internal",
        badge: `PATHGUIDE ARCHITECT · CREDENTIAL STRATEGY (${certDocs.length} MATCH${certDocs.length > 1 ? "ES" : ""})`,
        executiveAnswer:
          certDocs.length > 1
            ? `Here is the verified credential breakdown and recommended sequence for ${certDocs.map((c) => c.title.split(" — ")[0]).join(", ")}:`
            : primary.summary,
        sections: [
          ...certDocs.slice(0, 3).map((cd) => ({
            heading: cd.title,
            bullets: [cd.summary, ...cd.details]
          })),
          ...(relatedTrack
            ? [
                {
                  heading: `Study Plan inside ${relatedTrack.ecosystem}`,
                  bullets: [
                    `Follow ${relatedTrack.title} (${relatedTrack.totalHours}h total, ~${Math.ceil(relatedTrack.totalHours / pace)} wks at ${pace}h/wk).`,
                    ...relatedTrack.stages.slice(1, 3).map((s) => `Prep focus: ${s.title}`)
                  ]
                }
              ]
            : [])
        ],
        watchout: hasRetired
          ? "Important: Retired credentials must NOT be booked—follow the listed replacement path instead."
          : hasVerify
          ? "Notice: At least one credential here carries a VERIFY flag — confirm exam code and registration directly on the vendor portal."
          : "Never schedule an exam before checking official prerequisites (for example, Microsoft AB-100 requires an active associate certification such as AI-103).",
        followUps: [
          relatedTrack ? `Show full ${relatedTrack.ecosystem} syllabus` : "Compare Microsoft vs AWS FDE",
          "What is my current learning progress?",
          "How should I structure my capstone?"
        ],
        links: [
          ...(relatedTrack ? [{ label: `Open ${relatedTrack.ecosystem} Track`, href: `/tracks/${relatedTrack.slug}` }] : []),
          { label: "Track on Certification Radar", href: "/certifications" },
          ...(official ? [{ label: official.portalName, href: official.certUrl, external: true }] : [])
        ],
        primaryDocId: primary.id
      };
    }
  }

  // 4. Career / Interview / Playbook / POC / Capstone intent
  if (/\b(career|interview|job|hire|switch|poc|2-week|scoping|discovery|capstone|portfolio|debug|playbook)\b/i.test(qLower) && matchedTracks.length === 0) {
    return buildCareerPlaybookResponse(qLower, idx.docs);
  }

  // 5. Single Track overview / study request
  if (matchedTracks.length === 1 && /\b(track|path|roadmap|start|learn|syllabus|course|study|how|tell|overview|about)\b/i.test(qLower)) {
    const tr = matchedTracks[0];
    const official = idx.officialSources.find((s) => s.ecosystem === tr.ecosystem);
    return buildTrackArchitectureResponse(tr, pace, official);
  }

  // 6. Multi-document search synthesis across all knowledge docs
  const tokens = tokenize(question);
  const ranked = idx.docs
    .map((doc) => ({ doc, score: scoreDoc(doc, question, tokens) }))
    .filter((item) => item.score >= 5)
    .sort((a, b) => b.score - a.score);

  if (ranked.length > 0) {
    const top = ranked[0].doc;
    const secondary = ranked.slice(1, 3).map((r) => r.doc);
    const links: Array<{ label: string; href: string; external?: boolean }> = [
      { label: `Open in ${top.ecosystem}`, href: top.url }
    ];
    if (top.officialUrl) {
      links.push({ label: "Official Vendor Source", href: top.officialUrl, external: true });
    }
    if (secondary[0] && secondary[0].url !== top.url) {
      links.push({ label: `Related: ${secondary[0].ecosystem}`, href: secondary[0].url });
    }

    return {
      sourceTier: "internal",
      badge: `PATHGUIDE ARCHITECT · ${top.kind.toUpperCase()} SYNTHESIS`,
      executiveAnswer: `${top.title} — ${top.summary}`,
      sections: [
        {
          heading: "Key Implementation & Study Details",
          bullets: top.details
        },
        ...(secondary.length > 0
          ? [
              {
                heading: "Related Curriculum & Credentials",
                bullets: secondary.map((d) => `${d.ecosystem}: ${d.title}`)
              }
            ]
          : [])
      ],
      followUps: [
        `What certifications map to ${top.ecosystem}?`,
        "What is my current learning progress?",
        "How do FDEs scope a 2-week POC?"
      ],
      links,
      primaryDocId: top.id
    };
  }

  return null;
}
