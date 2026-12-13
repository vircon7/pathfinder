// Optional Supabase Edge Function: grounded fallback for PathGuide learner chat.
// Deploy with: supabase functions deploy learner-chat
// Searches only official vendor documentation domains when internal site results miss.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const OFFICIAL_PORTALS = [
  { ecosystem: "Microsoft", label: "Microsoft Learn Credentials", href: "https://learn.microsoft.com/en-us/credentials/", keys: ["microsoft", "azure", "ai-103", "ab-100", "gh-300", "copilot"] },
  { ecosystem: "AWS", label: "AWS Certification", href: "https://aws.amazon.com/certification/", keys: ["aws", "bedrock", "aif-c01", "mla-c01", "aip-c01"] },
  { ecosystem: "Google Cloud", label: "Google Cloud Certification", href: "https://cloud.google.com/learn/certification", keys: ["google", "gcp", "vertex", "gail", "ace", "pmle"] },
  { ecosystem: "Anthropic", label: "Anthropic Academy", href: "https://anthropic.skilljar.com/", keys: ["anthropic", "claude", "ccar", "mcp"] },
  { ecosystem: "OpenAI", label: "OpenAI Academy", href: "https://academy.openai.com/", keys: ["openai", "chatgpt", "codex", "academy"] },
  { ecosystem: "NVIDIA", label: "NVIDIA Training & Certification", href: "https://www.nvidia.com/en-us/training/certification/", keys: ["nvidia", "dli", "nim", "cuda", "nca-genl", "ncp-genl"] },
  { ecosystem: "Databricks", label: "Databricks Certification", href: "https://www.databricks.com/learn/certification", keys: ["databricks", "lakehouse", "mlflow", "dbx"] },
  { ecosystem: "IBM Quantum", label: "IBM Quantum Learning", href: "https://quantum.cloud.ibm.com/learning", keys: ["ibm", "quantum", "qiskit", "c1000-179"] }
];

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { question } = await req.json();
    const q = String(question || "").toLowerCase();

    const matched = OFFICIAL_PORTALS.filter((p) => p.keys.some((k) => q.includes(k)));
    const sources = (matched.length > 0 ? matched : OFFICIAL_PORTALS.slice(0, 4)).map((p) => ({
      label: `${p.ecosystem}: ${p.label}`,
      href: p.href
    }));

    return new Response(
      JSON.stringify({
        answer:
          "Verified details were not found in the local syllabus index. Please consult these official vendor portals directly for authoritative exam codes, prerequisites, and platform documentation:",
        sources
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});
