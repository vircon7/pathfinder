import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const COMPLETED_KEY = "fde_pathfinder_completed_v1";
export const PACE_KEY = "fde_pathfinder_weekly_hours_v1";
export const CERTS_KEY = "fde_pathfinder_certs_v1";

export type LearnerCertStage = "none" | "planned" | "scheduled" | "passed";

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
  } else {
    await supabase.from("learner_profiles").upsert(
      {
        user_id: userId,
        weekly_hours: localPace,
        selected_track_id: defaultTrackId ?? profileRow?.selected_track_id ?? null,
        updated_at: nowIso
      },
      { onConflict: "user_id" }
    );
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
        updated_at: new Date().toISOString()
      },
      { onConflict: "user_id" }
    );
  }
  return clamped;
}