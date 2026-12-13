import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { safeHttpUrl } from "./safeUrl";

export const COMPLETED_KEY = "fde_pathfinder_completed_v1";
export const PACE_KEY = "fde_pathfinder_weekly_hours_v1";
export const CERTS_KEY = "fde_pathfinder_certs_v1";
export const MILESTONES_KEY = "fde_pathfinder_milestones_v1";
export const HELP_REQUESTS_KEY = "fde_pathfinder_help_v1";
export const FEEDBACK_KEY = "fde_pathfinder_feedback_v1";
export const SESSION_ID_KEY = "fde_pathfinder_session_id_v1";

export type LearnerCertStage = "none" | "planned" | "scheduled" | "passed";

export interface LocalMilestone {
  id: string;
  track_id: string;
  title: string;
  project_url: string;
  demo_url: string;
  notes: string;
  status: "draft" | "submitted" | "reviewed";
  created_at: string;
}

export interface LocalHelpRequest {
  id: string;
  track_id: string;
  category: "technical" | "scoping" | "certification" | "career";
  message: string;
  status: "open" | "in_progress" | "resolved";
  admin_reply?: string | null;
  created_at: string;
}

export interface LocalFeedbackItem {
  id: string;
  source: "dashboard_form" | "pathguide_agent" | "site_footer";
  category: "curriculum" | "platform_ux" | "certification" | "pathguide_ai" | "bug" | "feature_request";
  track_id?: string | null;
  rating: number;
  nps_score?: number | null;
  learner_name?: string | null;
  learner_email?: string | null;
  message: string;
  email_dispatched?: boolean;
  status: "new" | "acknowledged" | "resolved";
  created_at: string;
}

export interface AdminAuthStatus {
  authenticated: boolean;
  email: string;
  is_admin_email: boolean;
  aal: "aal1" | "aal2" | string;
  mfa_verified: boolean;
}

export interface AdminDashboardSnapshot {
  generated_at: string;
  window_days: number;
  summary: {
    total_learners: number;
    new_learners_window: number;
    active_24h: number;
    active_7d: number;
    active_30d: number;
    activated_learners: number;
    power_learners_3plus: number;
    total_modules_completed: number;
    open_help_requests: number;
    resolved_help_requests: number;
    submitted_projects: number;
    reviewed_projects: number;
    certs_passed_total: number;
    site_sessions_window: number;
    page_views_window: number;
    site_clicks_window: number;
    chat_queries_window: number;
    chat_internal_hits_window: number;
    chat_helpful_yes: number;
    chat_helpful_no: number;
    feedback_total: number;
    feedback_new: number;
    avg_rating: number;
    nps_score: number;
  };
  daily_trend: Array<{ day: string; completions: number; views: number; clicks: number; signups: number }>;
  provider_breakdown: Array<{ provider: string; count: number }>;
  track_stats: Array<{ track_id: string; learners: number; completed_modules: number; projects: number; open_help: number }>;
  top_pages: Array<{ path: string; views: number }>;
  top_clicks: Array<{ label: string; target: string; kind: string; clicks: number }>;
  chat_insights: Array<{ query: string; source_tier: string; hits: number; last_asked_at: string }>;
  cert_pipeline: Array<{ cert_code: string; planned: number; scheduled: number; passed: number }>;
  feedback_items: Array<{
    id: string;
    source: string;
    category: string;
    track_id: string | null;
    rating: number;
    nps_score: number | null;
    learner_name: string;
    learner_email: string | null;
    message: string;
    notify_admin: boolean;
    email_dispatched: boolean;
    status: "new" | "acknowledged" | "resolved";
    admin_notes: string | null;
    created_at: string;
  }>;
  learners: Array<{
    user_id: string;
    display_name: string;
    email: string | null;
    auth_provider: string;
    selected_track_id: string | null;
    weekly_hours: number;
    capstone_status: string;
    capstone_repo_url: string | null;
    last_seen_at: string;
    created_at: string;
    modules_completed: number;
    certs_passed: number;
    open_help: number;
  }>;
  help_requests: Array<{
    id: string;
    user_id: string;
    learner_name: string;
    learner_email: string | null;
    track_id: string;
    module_id: string | null;
    category: string;
    message: string;
    status: "open" | "in_progress" | "resolved";
    admin_reply: string | null;
    created_at: string;
  }>;
  milestones: Array<{
    id: string;
    user_id: string;
    learner_name: string;
    learner_email: string | null;
    track_id: string;
    title: string;
    project_url: string | null;
    demo_url: string | null;
    notes: string | null;
    status: "draft" | "submitted" | "reviewed";
    created_at: string;
  }>;
  audit_logs: Array<{
    id: string;
    actor_email: string;
    action: string;
    target_id: string | null;
    details: Record<string, unknown>;
    created_at: string;
  }>;
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (cachedClient) return cachedClient;

  const url = import.meta.env.PUBLIC_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.PUBLIC_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !anonKey) return null;

  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });

  return cachedClient;
}

function getSessionId(): string {
  try {
    let sid = sessionStorage.getItem(SESSION_ID_KEY);
    if (!sid) {
      sid = `s-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
      sessionStorage.setItem(SESSION_ID_KEY, sid);
    }
    return sid;
  } catch {
    return "s-anon";
  }
}

export async function trackSiteEvent(
  eventType:
    | "page_view"
    | "site_click"
    | "chat_query"
    | "chat_feedback"
    | "module_completed"
    | "track_opened"
    | "feedback_submitted",
  opts?: { trackId?: string; path?: string; meta?: Record<string, unknown> }
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data?.session?.user?.id ?? null;
    const rawMeta = opts?.meta ?? {};
    const sanitizedMeta: Record<string, unknown> = {};
    if (typeof rawMeta.query === "string") sanitizedMeta.query = rawMeta.query.slice(0, 200);
    if (typeof rawMeta.source_tier === "string") sanitizedMeta.source_tier = rawMeta.source_tier.slice(0, 40);
    if (typeof rawMeta.doc_id === "string") sanitizedMeta.doc_id = rawMeta.doc_id.slice(0, 120);
    if (typeof rawMeta.label === "string") sanitizedMeta.label = rawMeta.label.slice(0, 80);
    if (typeof rawMeta.target === "string") sanitizedMeta.target = rawMeta.target.slice(0, 140);
    if (typeof rawMeta.kind === "string") sanitizedMeta.kind = rawMeta.kind.slice(0, 32);
    if (typeof rawMeta.helpful === "string") sanitizedMeta.helpful = rawMeta.helpful.slice(0, 12);
    if (typeof rawMeta.category === "string") sanitizedMeta.category = rawMeta.category.slice(0, 40);

    await supabase.from("site_events").insert({
      user_id: userId,
      session_id: getSessionId().slice(0, 80),
      event_type: eventType,
      track_id: opts?.trackId ? opts.trackId.slice(0, 80) : null,
      path: (opts?.path ?? (typeof window !== "undefined" ? window.location.pathname : "/")).slice(0, 200),
      meta: sanitizedMeta
    });
  } catch {
    // Non-blocking telemetry
  }
}

export function getLocalCompletedIds(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(COMPLETED_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function setLocalCompletedIds(ids: string[]): void {
  const unique = [...new Set(ids.map(String))];
  localStorage.setItem(COMPLETED_KEY, JSON.stringify(unique));
  window.dispatchEvent(new CustomEvent("fde:progress-updated", { detail: { completedIds: unique } }));
}

export function getLocalWeeklyHours(): number {
  const raw = Number(localStorage.getItem(PACE_KEY) || "8");
  return Number.isFinite(raw) ? Math.min(80, Math.max(1, Math.round(raw))) : 8;
}

export function setLocalWeeklyHours(hours: number): number {
  const clamped = Math.min(80, Math.max(1, Math.round(Number(hours) || 8)));
  localStorage.setItem(PACE_KEY, String(clamped));
  window.dispatchEvent(new CustomEvent("fde:pace-updated", { detail: { weeklyHours: clamped } }));
  return clamped;
}

export function getLocalCertMap(): Record<string, LearnerCertStage> {
  try {
    const parsed = JSON.parse(localStorage.getItem(CERTS_KEY) || "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, LearnerCertStage>) : {};
  } catch {
    return {};
  }
}

export function setLocalCertMap(map: Record<string, LearnerCertStage>): void {
  localStorage.setItem(CERTS_KEY, JSON.stringify(map));
  window.dispatchEvent(new CustomEvent("fde:certs-updated", { detail: { certMap: map } }));
}

export function getLocalMilestones(): LocalMilestone[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(MILESTONES_KEY) || "[]");
    return Array.isArray(parsed) ? (parsed as LocalMilestone[]) : [];
  } catch {
    return [];
  }
}

export function getLocalHelpRequests(): LocalHelpRequest[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(HELP_REQUESTS_KEY) || "[]");
    return Array.isArray(parsed) ? (parsed as LocalHelpRequest[]) : [];
  } catch {
    return [];
  }
}

export function getLocalFeedback(): LocalFeedbackItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(FEEDBACK_KEY) || "[]");
    return Array.isArray(parsed) ? (parsed as LocalFeedbackItem[]) : [];
  } catch {
    return [];
  }
}

export async function submitLearnerFeedbackCloud(payload: {
  source: "dashboard_form" | "pathguide_agent" | "site_footer";
  category: "curriculum" | "platform_ux" | "certification" | "pathguide_ai" | "bug" | "feature_request";
  track_id?: string;
  rating: number;
  nps_score?: number | null;
  learner_name?: string;
  learner_email?: string;
  message: string;
}): Promise<{ item: LocalFeedbackItem; cloudSaved: boolean; emailDispatched: boolean; note: string }> {
  const cleanMsg = payload.message.trim().slice(0, 2000);
  const cleanRating = Math.min(5, Math.max(1, Math.round(Number(payload.rating || 5))));
  const cleanNps =
    payload.nps_score === null || payload.nps_score === undefined
      ? null
      : Math.min(10, Math.max(0, Math.round(Number(payload.nps_score))));

  const localItem: LocalFeedbackItem = {
    id: `local-fb-${Date.now()}`,
    source: payload.source,
    category: payload.category,
    track_id: payload.track_id ? payload.track_id.slice(0, 80) : null,
    rating: cleanRating,
    nps_score: cleanNps,
    learner_name: payload.learner_name?.trim().slice(0, 100) || null,
    learner_email: payload.learner_email?.trim().slice(0, 160) || null,
    message: cleanMsg,
    email_dispatched: false,
    status: "new",
    created_at: new Date().toISOString()
  };

  const nextLocal = [localItem, ...getLocalFeedback()].slice(0, 25);
  try {
    localStorage.setItem(FEEDBACK_KEY, JSON.stringify(nextLocal));
  } catch {}
  window.dispatchEvent(new CustomEvent("fde:feedback-updated", { detail: { items: nextLocal } }));

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      item: localItem,
      cloudSaved: false,
      emailDispatched: false,
      note: "Saved locally (Supabase client offline)."
    };
  }

  let cloudSaved = false;
  let insertedId = "";
  let emailDispatched = false;
  let note = "Saved to Admin Feedback Inbox.";

  try {
    const { data: authData } = await supabase.auth.getUser();
    const user = authData?.user;
    const effectiveName =
      localItem.learner_name ||
      (user?.user_metadata?.full_name as string | undefined) ||
      (user?.user_metadata?.name as string | undefined) ||
      null;
    const effectiveEmail = localItem.learner_email || user?.email || null;

    const newUuid = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "";
    const { error: insErr } = await supabase.from("learner_feedback").insert({
      ...(newUuid ? { id: newUuid } : {}),
      user_id: user?.id ?? null,
      session_id: getSessionId().slice(0, 80),
      source: localItem.source,
      category: localItem.category,
      track_id: localItem.track_id,
      rating: localItem.rating,
      nps_score: localItem.nps_score,
      learner_name: effectiveName,
      learner_email: effectiveEmail,
      message: localItem.message,
      notify_admin: true
    });

    if (!insErr) {
      cloudSaved = true;
      insertedId = newUuid;
      void trackSiteEvent("feedback_submitted", {
        trackId: localItem.track_id || undefined,
        meta: { category: localItem.category, kind: localItem.source }
      });
    }

    const { data: fnData } = await supabase.functions.invoke("submit-feedback", {
      body: {
        feedback_id: insertedId || undefined,
        source: localItem.source,
        category: localItem.category,
        track_id: localItem.track_id,
        rating: localItem.rating,
        nps_score: localItem.nps_score,
        learner_name: effectiveName,
        learner_email: effectiveEmail,
        message: localItem.message
      }
    });

    if (fnData && typeof fnData === "object") {
      emailDispatched = Boolean((fnData as { email_dispatched?: boolean }).email_dispatched);
      if ((fnData as { note?: string }).note) {
        note = String((fnData as { note: string }).note);
      }
    }
  } catch {
    // Non-blocking fallback
  }

  return {
    item: { ...localItem, id: insertedId || localItem.id, email_dispatched: emailDispatched },
    cloudSaved,
    emailDispatched,
    note
  };
}

export async function submitMilestoneCloud(payload: {
  track_id: string;
  title: string;
  project_url: string;
  demo_url: string;
  notes: string;
}): Promise<LocalMilestone[]> {
  const cleanTitle = payload.title.trim().slice(0, 160);
  const cleanRepo = safeHttpUrl(payload.project_url) || "";
  const cleanDemo = safeHttpUrl(payload.demo_url) || "";
  const cleanNotes = payload.notes.trim().slice(0, 2000);

  const localItem: LocalMilestone = {
    id: `local-${Date.now()}`,
    track_id: payload.track_id.slice(0, 80),
    title: cleanTitle,
    project_url: cleanRepo,
    demo_url: cleanDemo,
    notes: cleanNotes,
    status: "submitted",
    created_at: new Date().toISOString()
  };

  const nextLocal = [localItem, ...getLocalMilestones()];
  localStorage.setItem(MILESTONES_KEY, JSON.stringify(nextLocal));

  const supabase = getSupabaseClient();
  if (!supabase) return nextLocal;

  const { data: authData } = await supabase.auth.getUser();
  const user = authData?.user;
  if (!user) return nextLocal;

  const { data: inserted } = await supabase
    .from("learner_milestones")
    .insert({
      user_id: user.id,
      track_id: localItem.track_id,
      title: localItem.title,
      project_url: localItem.project_url || null,
      demo_url: localItem.demo_url || null,
      notes: localItem.notes || null,
      status: "submitted"
    })
    .select()
    .maybeSingle();

  await supabase.from("learner_profiles").upsert(
    {
      user_id: user.id,
      capstone_repo_url: localItem.project_url || null,
      capstone_demo_url: localItem.demo_url || null,
      capstone_status: "submitted",
      last_seen_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    },
    { onConflict: "user_id" }
  );

  if (inserted) {
    const merged = [inserted as LocalMilestone, ...nextLocal.filter((m) => m.id !== localItem.id)];
    localStorage.setItem(MILESTONES_KEY, JSON.stringify(merged));
    return merged;
  }
  return nextLocal;
}

export async function submitHelpRequestCloud(payload: {
  track_id: string;
  category: "technical" | "scoping" | "certification" | "career";
  message: string;
}): Promise<LocalHelpRequest[]> {
  const localItem: LocalHelpRequest = {
    id: `local-${Date.now()}`,
    track_id: payload.track_id.slice(0, 80),
    category: payload.category,
    message: payload.message.trim().slice(0, 2000),
    status: "open",
    admin_reply: null,
    created_at: new Date().toISOString()
  };

  const nextLocal = [localItem, ...getLocalHelpRequests()];
  localStorage.setItem(HELP_REQUESTS_KEY, JSON.stringify(nextLocal));

  const supabase = getSupabaseClient();
  if (!supabase) return nextLocal;

  const { data: authData } = await supabase.auth.getUser();
  const user = authData?.user;
  if (!user) return nextLocal;

  const { data: inserted } = await supabase
    .from("help_requests")
    .insert({
      user_id: user.id,
      track_id: localItem.track_id,
      category: localItem.category,
      message: localItem.message,
      status: "open"
    })
    .select()
    .maybeSingle();

  if (inserted) {
    const merged = [inserted as LocalHelpRequest, ...nextLocal.filter((h) => h.id !== localItem.id)];
    localStorage.setItem(HELP_REQUESTS_KEY, JSON.stringify(merged));
    return merged;
  }
  return nextLocal;
}

export async function setCertStageCloud(certCode: string, stage: LearnerCertStage): Promise<Record<string, LearnerCertStage>> {
  const nextMap = { ...getLocalCertMap() };
  if (stage === "none") {
    delete nextMap[certCode];
  } else {
    nextMap[certCode] = stage;
  }
  setLocalCertMap(nextMap);

  const supabase = getSupabaseClient();
  if (!supabase) return nextMap;

  const { data: authData } = await supabase.auth.getUser();
  const user = authData?.user;
  if (!user) return nextMap;

  if (stage === "none") {
    await supabase.from("cert_progress").delete().eq("user_id", user.id).eq("cert_code", certCode);
  } else {
    await supabase.from("cert_progress").upsert(
      {
        user_id: user.id,
        cert_code: certCode,
        status: stage,
        updated_at: new Date().toISOString()
      },
      { onConflict: "user_id,cert_code" }
    );
  }

  return nextMap;
}

export async function syncLocalToSupabase(userId: string, defaultTrackId?: string): Promise<string[]> {
  const supabase = getSupabaseClient();
  const localIds = getLocalCompletedIds();
  const localPace = getLocalWeeklyHours();

  if (!supabase || !userId) return localIds;

  const { data: userRes } = await supabase.auth.getUser();
  const userObj = userRes?.user;
  const displayName =
    (userObj?.user_metadata?.full_name as string | undefined) ||
    (userObj?.user_metadata?.name as string | undefined) ||
    userObj?.email ||
    null;
  const authProvider =
    (userObj?.app_metadata?.provider as string | undefined) ||
    userObj?.identities?.[0]?.provider ||
    "email";

  const { data: remoteRows, error: fetchErr } = await supabase
    .from("module_progress")
    .select("module_id, status")
    .eq("user_id", userId);

  if (fetchErr) {
    console.warn("Could not load module_progress:", fetchErr.message);
    return localIds;
  }

  const remoteCompleted = new Set(
    (remoteRows ?? [])
      .filter((r) => r.status === "completed")
      .map((r) => String(r.module_id))
  );

  const nowIso = new Date().toISOString();
  const toUpsert = localIds
    .filter((id) => !remoteCompleted.has(id))
    .map((module_id) => ({
      user_id: userId,
      track_id: defaultTrackId || "fde-general",
      module_id,
      status: "completed",
      completed_at: nowIso,
      updated_at: nowIso
    }));

  if (toUpsert.length > 0) {
    await supabase.from("module_progress").upsert(toUpsert, { onConflict: "user_id,module_id" });
  }

  const merged = [...new Set([...localIds, ...remoteCompleted])];
  localStorage.setItem(COMPLETED_KEY, JSON.stringify(merged));

  const { data: remoteCerts } = await supabase
    .from("cert_progress")
    .select("cert_code, status")
    .eq("user_id", userId);

  const localCerts = getLocalCertMap();
  const mergedCerts: Record<string, LearnerCertStage> = { ...localCerts };
  for (const row of remoteCerts ?? []) {
    if (row.cert_code && row.status) {
      mergedCerts[String(row.cert_code)] = row.status as LearnerCertStage;
    }
  }
  for (const [code, stage] of Object.entries(localCerts)) {
    if (stage !== "none" && !(remoteCerts ?? []).some((r) => r.cert_code === code)) {
      await supabase.from("cert_progress").upsert(
        { user_id: userId, cert_code: code, status: stage, updated_at: nowIso },
        { onConflict: "user_id,cert_code" }
      );
    }
  }
  setLocalCertMap(mergedCerts);

  const { data: profileRow } = await supabase
    .from("learner_profiles")
    .select("weekly_hours, selected_track_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (profileRow?.weekly_hours && !localStorage.getItem(PACE_KEY)) {
    setLocalWeeklyHours(Number(profileRow.weekly_hours));
  }

  await supabase.from("learner_profiles").upsert(
    {
      user_id: userId,
      display_name: displayName,
      email: userObj?.email ?? null,
      auth_provider: authProvider,
      weekly_hours: localPace,
      selected_track_id: defaultTrackId ?? profileRow?.selected_track_id ?? null,
      last_seen_at: nowIso,
      updated_at: nowIso
    },
    { onConflict: "user_id" }
  );

  const { data: remoteMilestones } = await supabase
    .from("learner_milestones")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (remoteMilestones && remoteMilestones.length > 0) {
    localStorage.setItem(MILESTONES_KEY, JSON.stringify(remoteMilestones));
    window.dispatchEvent(new CustomEvent("fde:milestones-updated", { detail: remoteMilestones }));
  }

  const { data: remoteHelp } = await supabase
    .from("help_requests")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (remoteHelp && remoteHelp.length > 0) {
    localStorage.setItem(HELP_REQUESTS_KEY, JSON.stringify(remoteHelp));
    window.dispatchEvent(new CustomEvent("fde:help-updated", { detail: remoteHelp }));
  }

  window.dispatchEvent(new CustomEvent("fde:progress-updated", { detail: { completedIds: merged } }));
  return merged;
}

export async function setModuleCompletionCloud(
  moduleId: string,
  completed: boolean,
  trackId = "fde-general"
): Promise<string[]> {
  const current = new Set(getLocalCompletedIds());
  if (completed) current.add(moduleId);
  else current.delete(moduleId);

  const nextList = [...current];
  setLocalCompletedIds(nextList);

  const supabase = getSupabaseClient();
  if (!supabase) return nextList;

  const { data: authData } = await supabase.auth.getUser();
  const user = authData?.user;
  if (!user) return nextList;

  const nowIso = new Date().toISOString();
  if (completed) {
    await supabase.from("module_progress").upsert(
      {
        user_id: user.id,
        track_id: trackId,
        module_id: moduleId,
        status: "completed",
        completed_at: nowIso,
        updated_at: nowIso
      },
      { onConflict: "user_id,module_id" }
    );
  } else {
    await supabase.from("module_progress").delete().eq("user_id", user.id).eq("module_id", moduleId);
  }

  await supabase.from("learner_profiles").upsert(
    { user_id: user.id, selected_track_id: trackId, last_seen_at: nowIso, updated_at: nowIso },
    { onConflict: "user_id" }
  );

  return nextList;
}

export async function saveWeeklyHoursCloud(hours: number): Promise<number> {
  const clamped = setLocalWeeklyHours(hours);
  const supabase = getSupabaseClient();
  if (!supabase) return clamped;

  const { data: authData } = await supabase.auth.getUser();
  if (authData?.user) {
    await supabase.from("learner_profiles").upsert(
      {
        user_id: authData.user.id,
        weekly_hours: clamped,
        last_seen_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      },
      { onConflict: "user_id" }
    );
  }
  return clamped;
}

export async function getAdminAuthStatus(): Promise<AdminAuthStatus> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { authenticated: false, email: "", is_admin_email: false, aal: "aal1", mfa_verified: false };
  }
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) {
    return { authenticated: false, email: "", is_admin_email: false, aal: "aal1", mfa_verified: false };
  }

  const { data, error } = await supabase.rpc("get_admin_auth_status");
  if (error || !data) {
    return {
      authenticated: true,
      email: user.email || "",
      is_admin_email: false,
      aal: "aal1",
      mfa_verified: false
    };
  }
  return data as AdminAuthStatus;
}

export async function fetchAdminSnapshot(windowDays = 30): Promise<{
  ok: boolean;
  reason?: "no-client" | "signed-out" | "forbidden" | "mfa-required" | "schema-missing";
  message?: string;
  data?: AdminDashboardSnapshot;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, reason: "no-client", message: "Supabase client is not configured." };

  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) return { ok: false, reason: "signed-out", message: "Sign in with an authorized admin account." };

  const { data, error } = await supabase.rpc("get_admin_dashboard_snapshot", { p_days: windowDays });
  if (error) {
    const msg = error.message || "";
    if (msg.includes("MFA_REQUIRED")) {
      return { ok: false, reason: "mfa-required", message: msg };
    }
    if (msg.toLowerCase().includes("forbidden") || msg.toLowerCase().includes("admin")) {
      return { ok: false, reason: "forbidden", message: `Account ${user.email || ""} is not authorized for the Executive Admin Portal.` };
    }
    return { ok: false, reason: "schema-missing", message: msg };
  }

  return { ok: true, data: data as AdminDashboardSnapshot };
}

export async function logAdminAction(
  action: string,
  targetId?: string,
  details?: Record<string, unknown>
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    await supabase.rpc("log_admin_action", {
      p_action: action,
      p_target_id: targetId ?? null,
      p_details: details ?? {}
    });
  } catch {
    // Non-blocking
  }
}

export async function updateHelpRequestAdmin(
  requestId: string,
  status: "open" | "in_progress" | "resolved",
  adminReply: string
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from("help_requests")
    .update({
      status,
      admin_reply: adminReply,
      updated_at: nowIso,
      resolved_at: status === "resolved" ? nowIso : null
    })
    .eq("id", requestId);
  if (!error) {
    await logAdminAction("mentor_reply", requestId, { status });
  }
  return !error;
}

export async function updateMilestoneStatusAdmin(
  milestoneId: string,
  status: "draft" | "submitted" | "reviewed"
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  const { error } = await supabase
    .from("learner_milestones")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", milestoneId);
  if (!error) {
    await logAdminAction("milestone_review", milestoneId, { status });
  }
  return !error;
}

export async function updateFeedbackAdmin(
  feedbackId: string,
  status: "new" | "acknowledged" | "resolved",
  adminNotes: string
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  const { error } = await supabase
    .from("learner_feedback")
    .update({
      status,
      admin_notes: adminNotes.trim().slice(0, 2000) || null,
      updated_at: new Date().toISOString()
    })
    .eq("id", feedbackId);
  if (!error) {
    await logAdminAction("feedback_update", feedbackId, { status });
  }
  return !error;
}
