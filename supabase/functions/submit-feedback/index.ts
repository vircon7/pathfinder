// Supabase Edge Function: receives learner feedback / ratings & notifies admin inbox.
// Deploy with: npx --yes supabase functions deploy submit-feedback --project-ref xjcfedthgaeythnvwlcc
// Optional Secrets (set in Supabase Edge Functions -> Secrets, NEVER commit to Git):
//   ADMIN_NOTIFY_EMAIL = <your admin email address>
//   RESEND_API_KEY     = <your resend.com API key>

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://fdepathfinder.pages.dev",
  "http://localhost:4321",
  "http://127.0.0.1:4321"
]);

function getCorsHeaders(origin: string | null) {
  const allowOrigin = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://fdepathfinder.pages.dev";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
  };
}

function escapeText(val: unknown, maxLen: number): string {
  return String(val || "").replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req.headers.get("origin"));

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }

  try {
    const body = await req.json();
    const rating = Math.min(5, Math.max(1, Number(body?.rating || 5)));
    const nps = body?.nps_score === null || body?.nps_score === undefined ? null : Math.min(10, Math.max(0, Number(body.nps_score)));
    const category = escapeText(body?.category || "curriculum", 32);
    const source = escapeText(body?.source || "dashboard_form", 32);
    const trackId = escapeText(body?.track_id || "", 80);
    const learnerName = escapeText(body?.learner_name || "Anonymous Learner", 100);
    const learnerEmail = escapeText(body?.learner_email || "", 160);
    const message = String(body?.message || "").trim().slice(0, 2000);
    const feedbackId = escapeText(body?.feedback_id || "", 64);

    if (message.length < 3) {
      return new Response(JSON.stringify({ error: "Feedback message must be at least 3 characters." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const adminEmail = Deno.env.get("ADMIN_NOTIFY_EMAIL") || "";
    const resendKey = Deno.env.get("RESEND_API_KEY") || "";
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

    let emailSent = false;

    if (resendKey && adminEmail) {
      const subject = `[FDE Pathfinder Feedback] ${rating}/5 Stars · ${category}${trackId ? ` (${trackId})` : ""}`;
      const textBody = [
        `New Learner Feedback on FDE Pathfinder`,
        `Source: ${source}`,
        `Category: ${category}`,
        `Track: ${trackId || "General"}`,
        `Rating: ${rating} / 5`,
        `NPS Score: ${nps !== null ? `${nps} / 10` : "Not provided"}`,
        `Learner: ${learnerName}${learnerEmail ? ` <${learnerEmail}>` : ""}`,
        ``,
        `Message:`,
        message,
        ``,
        `Open Executive Admin Portal: https://fdepathfinder.pages.dev/admin/`
      ].join("\n");

      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${resendKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: "FDE Pathfinder Feedback <onboarding@resend.dev>",
          to: [adminEmail],
          reply_to: learnerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(learnerEmail) ? learnerEmail : undefined,
          subject,
          text: textBody
        })
      });

      emailSent = emailRes.ok;

      if (supabaseUrl && serviceRoleKey) {
        const adminClient = createClient(supabaseUrl, serviceRoleKey);
        if (feedbackId) {
          const { data: existing } = await adminClient
            .from("learner_feedback")
            .select("id")
            .eq("id", feedbackId)
            .maybeSingle();

          if (existing) {
            if (emailSent) {
              await adminClient.from("learner_feedback").update({ email_dispatched: true }).eq("id", feedbackId);
            }
          } else {
            await adminClient.from("learner_feedback").insert({
              id: feedbackId,
              source,
              category,
              track_id: trackId || null,
              rating,
              nps_score: nps,
              learner_name: learnerName,
              learner_email: learnerEmail || null,
              message,
              notify_admin: true,
              email_dispatched: emailSent,
              status: "new"
            });
          }
        }
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        email_dispatched: emailSent,
        note: emailSent
          ? "Feedback logged and emailed to Admin."
          : "Feedback logged to Executive Admin Portal Inbox (set RESEND_API_KEY & ADMIN_NOTIFY_EMAIL secrets in Supabase for direct email delivery)."
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});
