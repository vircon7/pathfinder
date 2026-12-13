import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const COMPLETED_KEY = "fde_pathfinder_completed_v1";
export const PACE_KEY = "fde_pathfinder_weekly_hours_v1";
export const CERTS_KEY = "fde_pathfinder_certs_v1";
export const MILESTONES_KEY = "fde_pathfinder_milestones_v1";
export const HELP_REQUESTS_KEY = "fde_pathfinder_help_v1";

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

export interface AdminDashboardSnapshot {
  generated_at: string;
  summary: {
    total_learners: number;
    active_7d: number;
    active_30d: number;
    activated_learners: number;
    total_modules_completed: number;
    open_help_requests: number;
    submitted_projects: number;
  };
  provider_breakdown: Array<{ provider: string; count: number }>;
  track_stats: Array<{ track_id: string; learners: number; completed_modules: number }>;
  cert_pipeline: Array<{ cert_code: string; planned: number; scheduled: number; passed: number }>;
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

export async function submitMilestoneCloud(payload: {
  track_id: string;
  title: string;
  project_url: string;
  demo_url: string;
  notes: string;
}): Promise<LocalMilestone[]> {
  const localItem: LocalMilestone = {
    id: `local-${Date.now()}`,
    track_id: payload.track_id,
    title: payload.title,
    project_url: payload.project_url,
    demo_url: payload.demo_url,
    notes: payload.notes,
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
      track_id: payload.track_id,
      title: payload.title,
      project_url: payload.project_url || null,
      demo_url: payload.demo_url || null,
      notes: payload.notes || null,
      status: "submitted"
    })
    .select()
    .maybeSingle();

  await supabase.from("learner_profiles").upsert(
    {
      user_id: user.id,
      capstone_repo_url: payload.project_url || null,
      capstone_demo_url: payload.demo_url || null,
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
    track_id: payload.track_id,
    category: payload.category,
    message: payload.message,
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
      track_id: payload.track_id,
      category: payload.category,
      message: payload.message,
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

  // Pull cloud milestones & help requests so learner sees admin replies/reviews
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

export async function fetchAdminSnapshot(): Promise<{
  ok: boolean;
  reason?: "no-client" | "signed-out" | "forbidden" | "schema-missing";
  message?: string;
  data?: AdminDashboardSnapshot;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, reason: "no-client", message: "Supabase client is not configured." };

  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return { ok: false, reason: "signed-out", message: "Sign in with an admin account to view live learner telemetry." };

  const { data, error } = await supabase.rpc("get_admin_dashboard_snapshot");
  if (error) {
    const msg = error.message || "";
    if (msg.toLowerCase().includes("forbidden") || msg.toLowerCase().includes("admin")) {
      return { ok: false, reason: "forbidden", message: `Account ${authData.user.email || ""} is not listed in public.admin_users.` };
    }
    return { ok: false, reason: "schema-missing", message: msg };
  }

  return { ok: true, data: data as AdminDashboardSnapshot };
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
  return !error;
}
