-- FDE Pathfinder: Hardened Executive Admin Backend (AAL2 TOTP MFA + Telemetry + Audit Logs)
-- Safe to re-run in Supabase SQL Editor (Project -> SQL Editor -> New Query)

create extension if not exists pgcrypto;

create table if not exists public.learner_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  email text,
  auth_provider text,
  selected_track_id text,
  weekly_hours integer not null default 8 check (weekly_hours between 1 and 80),
  capstone_repo_url text,
  capstone_demo_url text,
  capstone_status text not null default 'not_started' check (capstone_status in ('not_started', 'in_progress', 'submitted', 'reviewed')),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.learner_profiles add column if not exists display_name text;
alter table public.learner_profiles add column if not exists email text;
alter table public.learner_profiles add column if not exists auth_provider text;
alter table public.learner_profiles add column if not exists capstone_repo_url text;
alter table public.learner_profiles add column if not exists capstone_demo_url text;
alter table public.learner_profiles add column if not exists capstone_status text not null default 'not_started';
alter table public.learner_profiles add column if not exists last_seen_at timestamptz not null default now();

create table if not exists public.module_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null,
  module_id text not null,
  status text not null default 'completed' check (status in ('not_started', 'in_progress', 'completed')),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, module_id)
);

create table if not exists public.cert_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  cert_code text not null,
  status text not null default 'planned' check (status in ('planned', 'scheduled', 'passed')),
  proof_url text,
  target_date date,
  updated_at timestamptz not null default now(),
  primary key (user_id, cert_code)
);

create table if not exists public.learner_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null,
  title text not null,
  project_url text,
  demo_url text,
  notes text,
  status text not null default 'submitted' check (status in ('draft', 'submitted', 'reviewed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.help_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null,
  module_id text,
  category text not null default 'technical' check (category in ('technical', 'scoping', 'certification', 'career')),
  message text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  admin_reply text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.admin_users (
  email text primary key,
  role text not null default 'admin',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.admin_users add column if not exists is_active boolean not null default true;

-- Strict URL, payload size, and event-type constraints (idempotent)
do $$ begin
  alter table public.learner_profiles add constraint chk_lp_repo_http check (capstone_repo_url is null or capstone_repo_url ~* '^https?://');
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.learner_profiles add constraint chk_lp_demo_http check (capstone_demo_url is null or capstone_demo_url ~* '^https?://');
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.learner_milestones add constraint chk_lm_repo_http check (project_url is null or project_url ~* '^https?://');
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.learner_milestones add constraint chk_lm_demo_http check (demo_url is null or demo_url ~* '^https?://');
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.learner_milestones add constraint chk_lm_lengths check (char_length(title) <= 160 and (notes is null or char_length(notes) <= 2000));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.help_requests add constraint chk_hr_lengths check (char_length(message) <= 2000 and (admin_reply is null or char_length(admin_reply) <= 4000));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.cert_progress add constraint chk_cp_proof_http check (proof_url is null or proof_url ~* '^https?://');
exception when duplicate_object then null; end $$;

create table if not exists public.site_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  session_id text,
  event_type text not null,
  track_id text,
  path text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

do $$ begin
  alter table public.site_events drop constraint if exists chk_se_type;
  alter table public.site_events add constraint chk_se_type check (event_type in ('page_view', 'site_click', 'chat_query', 'chat_feedback', 'module_completed', 'track_opened', 'feedback_submitted'));
exception when others then null; end $$;

do $$ begin
  alter table public.site_events add constraint chk_se_sizes check (
    (session_id is null or char_length(session_id) <= 80) and
    (track_id is null or char_length(track_id) <= 80) and
    (path is null or char_length(path) <= 200) and
    octet_length(meta::text) <= 1024
  );
exception when duplicate_object then null; end $$;

create index if not exists idx_site_events_created_at on public.site_events (created_at desc);
create index if not exists idx_site_events_type on public.site_events (event_type);

-- Learner Feedback, Ratings & NPS (Coursera/Udemy Style + PathGuide AI Integrated)
create table if not exists public.learner_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  session_id text,
  source text not null default 'dashboard_form' check (source in ('dashboard_form', 'pathguide_agent', 'site_footer')),
  category text not null default 'curriculum' check (category in ('curriculum', 'platform_ux', 'certification', 'pathguide_ai', 'bug', 'feature_request')),
  track_id text,
  rating integer not null check (rating between 1 and 5),
  nps_score integer check (nps_score is null or nps_score between 0 and 10),
  learner_name text,
  learner_email text,
  message text not null,
  notify_admin boolean not null default true,
  email_dispatched boolean not null default false,
  status text not null default 'new' check (status in ('new', 'acknowledged', 'resolved')),
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$ begin
  alter table public.learner_feedback add constraint chk_lf_lengths check (
    (session_id is null or char_length(session_id) <= 80) and
    (track_id is null or char_length(track_id) <= 80) and
    (learner_name is null or char_length(learner_name) <= 100) and
    (learner_email is null or char_length(learner_email) <= 160) and
    char_length(message) between 3 and 2000 and
    (admin_notes is null or char_length(admin_notes) <= 2000)
  );
exception when duplicate_object then null; end $$;

create index if not exists idx_learner_feedback_created_at on public.learner_feedback (created_at desc);
create index if not exists idx_learner_feedback_status on public.learner_feedback (status);

-- Enterprise Admin Audit Trail
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_email text not null,
  action text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_created_at on public.admin_audit_logs (created_at desc);

alter table public.learner_profiles enable row level security;
alter table public.module_progress enable row level security;
alter table public.cert_progress enable row level security;
alter table public.learner_milestones enable row level security;
alter table public.help_requests enable row level security;
alter table public.admin_users enable row level security;
alter table public.site_events enable row level security;
alter table public.learner_feedback enable row level security;
alter table public.admin_audit_logs enable row level security;

-- 1. Check whether authenticated user's email is in active admin allowlist
create or replace function public.is_admin_email()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users au
    where au.is_active = true
      and lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- 2. Strict Admin + MFA (AAL2) guard enforced inside Postgres JWT claims
create or replace function public.is_admin_mfa()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin_email()
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin_mfa();
$$;

create or replace function public.get_admin_auth_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'authenticated', (auth.uid() is not null),
    'email', coalesce(auth.jwt() ->> 'email', ''),
    'is_admin_email', public.is_admin_email(),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'mfa_verified', (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
  );
$$;

-- Trigger guards to prevent learners from forging admin-only fields via self-updates
create or replace function public.enforce_learner_profile_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin_mfa() then
    if tg_op = 'INSERT' then
      if new.capstone_status = 'reviewed' then
        new.capstone_status := 'submitted';
      end if;
    elsif tg_op = 'UPDATE' then
      new.created_at := old.created_at;
      if new.capstone_status = 'reviewed' and old.capstone_status <> 'reviewed' then
        raise exception 'Forbidden: only AAL2 MFA admins can mark capstone_status as reviewed';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_learner_profile_guard on public.learner_profiles;
create trigger trg_learner_profile_guard
  before insert or update on public.learner_profiles
  for each row execute function public.enforce_learner_profile_guard();

create or replace function public.enforce_milestone_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin_mfa() then
    if new.status = 'reviewed' then
      raise exception 'Forbidden: only AAL2 MFA admins can mark milestones as reviewed';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_milestone_guard on public.learner_milestones;
create trigger trg_milestone_guard
  before insert or update on public.learner_milestones
  for each row execute function public.enforce_milestone_guard();

create or replace function public.enforce_feedback_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin_mfa() then
    if tg_op = 'INSERT' then
      new.status := 'new';
      new.admin_notes := null;
      new.email_dispatched := false;
    elsif tg_op = 'UPDATE' then
      raise exception 'Forbidden: only AAL2 MFA admins can update learner feedback';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_feedback_guard on public.learner_feedback;
create trigger trg_feedback_guard
  before insert or update on public.learner_feedback
  for each row execute function public.enforce_feedback_guard();

-- Granular Least-Privilege Row-Level Security Policies
drop policy if exists "Users manage own profile" on public.learner_profiles;
drop policy if exists "Profiles select own or admin" on public.learner_profiles;
drop policy if exists "Profiles insert own" on public.learner_profiles;
drop policy if exists "Profiles update own or admin" on public.learner_profiles;
create policy "Profiles select own or admin" on public.learner_profiles for select using (auth.uid() = user_id or public.is_admin_mfa());
create policy "Profiles insert own" on public.learner_profiles for insert with check (auth.uid() = user_id);
create policy "Profiles update own or admin" on public.learner_profiles for update using (auth.uid() = user_id or public.is_admin_mfa()) with check (auth.uid() = user_id or public.is_admin_mfa());

drop policy if exists "Users manage own module progress" on public.module_progress;
create policy "Users manage own module progress"
  on public.module_progress for all
  using (auth.uid() = user_id or public.is_admin_mfa())
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own cert progress" on public.cert_progress;
create policy "Users manage own cert progress"
  on public.cert_progress for all
  using (auth.uid() = user_id or public.is_admin_mfa())
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own milestones" on public.learner_milestones;
drop policy if exists "Milestones select own or admin" on public.learner_milestones;
drop policy if exists "Milestones insert own" on public.learner_milestones;
drop policy if exists "Milestones update admin only" on public.learner_milestones;
create policy "Milestones select own or admin" on public.learner_milestones for select using (auth.uid() = user_id or public.is_admin_mfa());
create policy "Milestones insert own" on public.learner_milestones for insert with check (auth.uid() = user_id and status in ('draft', 'submitted'));
create policy "Milestones update admin only" on public.learner_milestones for update using (public.is_admin_mfa()) with check (public.is_admin_mfa());

drop policy if exists "Users manage own help requests" on public.help_requests;
drop policy if exists "Help select own or admin" on public.help_requests;
drop policy if exists "Help insert own" on public.help_requests;
drop policy if exists "Help update admin only" on public.help_requests;
create policy "Help select own or admin" on public.help_requests for select using (auth.uid() = user_id or public.is_admin_mfa());
create policy "Help insert own" on public.help_requests for insert with check (auth.uid() = user_id and status = 'open' and admin_reply is null and resolved_at is null);
create policy "Help update admin only" on public.help_requests for update using (public.is_admin_mfa()) with check (public.is_admin_mfa());

drop policy if exists "Admins read admin_users" on public.admin_users;
create policy "Admins read admin_users"
  on public.admin_users for select
  using (public.is_admin_mfa());

drop policy if exists "Anyone can insert site_events" on public.site_events;
create policy "Anyone can insert site_events"
  on public.site_events for insert
  with check (user_id is null or auth.uid() = user_id);

drop policy if exists "Admins read site_events" on public.site_events;
create policy "Admins read site_events"
  on public.site_events for select
  using (public.is_admin_mfa());

drop policy if exists "Admins read/write audit logs" on public.admin_audit_logs;
create policy "Admins read/write audit logs"
  on public.admin_audit_logs for all
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

drop policy if exists "Anyone insert learner feedback" on public.learner_feedback;
drop policy if exists "Feedback select own or admin" on public.learner_feedback;
drop policy if exists "Feedback update admin only" on public.learner_feedback;
create policy "Anyone insert learner feedback"
  on public.learner_feedback for insert
  with check ((user_id is null or auth.uid() = user_id) and status = 'new' and admin_notes is null);
create policy "Feedback select own or admin"
  on public.learner_feedback for select
  using ((auth.uid() is not null and auth.uid() = user_id) or public.is_admin_mfa());
create policy "Feedback update admin only"
  on public.learner_feedback for update
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

-- Admin Audit Helper RPC
create or replace function public.log_admin_action(p_action text, p_target_id text default null, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin_mfa() then
    raise exception 'MFA_REQUIRED: Admin + AAL2 MFA privileges required';
  end if;

  insert into public.admin_audit_logs (actor_user_id, actor_email, action, target_id, details)
  values (auth.uid(), coalesce(auth.jwt() ->> 'email', 'unknown'), p_action, p_target_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

-- CEO / Executive Admin Dashboard Snapshot RPC (Strictly enforces Admin Email + AAL2 MFA)
create or replace function public.get_admin_dashboard_snapshot(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
  window_days integer := greatest(1, least(coalesce(p_days, 30), 3650));
begin
  if not public.is_admin_email() then
    raise exception 'Forbidden: account is not authorized for executive admin portal';
  end if;

  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA_REQUIRED: Verify Authenticator TOTP (AAL2) before loading executive telemetry';
  end if;

  insert into public.admin_audit_logs (actor_user_id, actor_email, action, details)
  values (auth.uid(), coalesce(auth.jwt() ->> 'email', 'unknown'), 'view_executive_snapshot', jsonb_build_object('window_days', window_days));

  select jsonb_build_object(
    'generated_at', now(),
    'window_days', window_days,
    'summary', (
      select jsonb_build_object(
        'total_learners', (select count(*) from public.learner_profiles),
        'new_learners_window', (select count(*) from public.learner_profiles where created_at >= now() - make_interval(days => window_days)),
        'active_24h', (select count(*) from public.learner_profiles where last_seen_at >= now() - interval '1 day'),
        'active_7d', (select count(*) from public.learner_profiles where last_seen_at >= now() - interval '7 days'),
        'active_30d', (select count(*) from public.learner_profiles where last_seen_at >= now() - interval '30 days'),
        'activated_learners', (select count(distinct user_id) from public.module_progress where status = 'completed'),
        'power_learners_3plus', (select count(*) from (select user_id from public.module_progress where status = 'completed' group by user_id having count(*) >= 3) q),
        'total_modules_completed', (select count(*) from public.module_progress where status = 'completed'),
        'open_help_requests', (select count(*) from public.help_requests where status in ('open', 'in_progress')),
        'resolved_help_requests', (select count(*) from public.help_requests where status = 'resolved'),
        'submitted_projects', (select count(*) from public.learner_milestones where status in ('submitted', 'reviewed')),
        'reviewed_projects', (select count(*) from public.learner_milestones where status = 'reviewed'),
        'certs_passed_total', (select count(*) from public.cert_progress where status = 'passed'),
        'site_sessions_window', (select count(distinct session_id) from public.site_events where session_id is not null and created_at >= now() - make_interval(days => window_days)),
        'page_views_window', (select count(*) from public.site_events where event_type = 'page_view' and created_at >= now() - make_interval(days => window_days)),
        'site_clicks_window', (select count(*) from public.site_events where event_type = 'site_click' and created_at >= now() - make_interval(days => window_days)),
        'chat_queries_window', (select count(*) from public.site_events where event_type = 'chat_query' and created_at >= now() - make_interval(days => window_days)),
        'chat_internal_hits_window', (select count(*) from public.site_events where event_type = 'chat_query' and (meta->>'source_tier') in ('internal', 'personal_db') and created_at >= now() - make_interval(days => window_days)),
        'chat_helpful_yes', (select count(*) from public.site_events where event_type = 'chat_feedback' and (meta->>'helpful') = 'yes' and created_at >= now() - make_interval(days => window_days)),
        'chat_helpful_no', (select count(*) from public.site_events where event_type = 'chat_feedback' and (meta->>'helpful') = 'no' and created_at >= now() - make_interval(days => window_days)),
        'feedback_total', (select count(*) from public.learner_feedback),
        'feedback_new', (select count(*) from public.learner_feedback where status = 'new'),
        'avg_rating', coalesce((select round(avg(rating)::numeric, 2) from public.learner_feedback), 0),
        'nps_score', coalesce((
          select round(
            (
              (count(*) filter (where nps_score >= 9)::numeric * 100.0 / nullif(count(*) filter (where nps_score is not null), 0))
              -
              (count(*) filter (where nps_score <= 6)::numeric * 100.0 / nullif(count(*) filter (where nps_score is not null), 0))
            ),
            0
          )
          from public.learner_feedback
        ), 0)
      )
    ),
    'daily_trend', coalesce((
      select jsonb_agg(row_to_json(d) order by d.day asc)
      from (
        select
          to_char(gs.day, 'YYYY-MM-DD') as day,
          (select count(*)::int from public.module_progress mp where mp.status = 'completed' and mp.completed_at::date = gs.day::date) as completions,
          (select count(*)::int from public.site_events se where se.event_type = 'page_view' and se.created_at::date = gs.day::date) as views,
          (select count(*)::int from public.site_events se where se.event_type = 'site_click' and se.created_at::date = gs.day::date) as clicks,
          (select count(*)::int from public.learner_profiles lp where lp.created_at::date = gs.day::date) as signups
        from generate_series((now() - interval '13 days')::date, now()::date, interval '1 day') as gs(day)
      ) d
    ), '[]'::jsonb),
    'provider_breakdown', coalesce((
      select jsonb_agg(row_to_json(p))
      from (
        select coalesce(nullif(auth_provider, ''), 'email') as provider, count(*)::int as count
        from public.learner_profiles
        group by 1
        order by 2 desc
      ) p
    ), '[]'::jsonb),
    'track_stats', coalesce((
      select jsonb_agg(row_to_json(t))
      from (
        select
          base.track_id,
          base.learners,
          base.completed_modules,
          (select count(*)::int from public.learner_milestones lm where lm.track_id = base.track_id) as projects,
          (select count(*)::int from public.help_requests hr where hr.track_id = base.track_id and hr.status in ('open', 'in_progress')) as open_help
        from (
          select
            coalesce(mp.track_id, lp.selected_track_id, 'unassigned') as track_id,
            count(distinct coalesce(mp.user_id, lp.user_id))::int as learners,
            count(mp.module_id) filter (where mp.status = 'completed')::int as completed_modules
          from public.learner_profiles lp
          full outer join public.module_progress mp on mp.user_id = lp.user_id
          group by coalesce(mp.track_id, lp.selected_track_id, 'unassigned')
        ) base
        order by base.completed_modules desc, base.learners desc
      ) t
    ), '[]'::jsonb),
    'top_pages', coalesce((
      select jsonb_agg(row_to_json(pg))
      from (
        select coalesce(path, '/') as path, count(*)::int as views
        from public.site_events
        where event_type = 'page_view'
          and created_at >= now() - make_interval(days => window_days)
        group by 1
        order by 2 desc
        limit 10
      ) pg
    ), '[]'::jsonb),
    'top_clicks', coalesce((
      select jsonb_agg(row_to_json(ck))
      from (
        select
          coalesce(nullif(meta->>'label', ''), 'Unnamed action') as label,
          coalesce(meta->>'target', '/') as target,
          coalesce(meta->>'kind', 'link') as kind,
          count(*)::int as clicks
        from public.site_events
        where event_type = 'site_click'
          and created_at >= now() - make_interval(days => window_days)
        group by 1, 2, 3
        order by 4 desc
        limit 12
      ) ck
    ), '[]'::jsonb),
    'chat_insights', coalesce((
      select jsonb_agg(row_to_json(ci))
      from (
        select
          coalesce(meta->>'query', '') as query,
          coalesce(meta->>'source_tier', 'internal') as source_tier,
          count(*)::int as hits,
          max(created_at) as last_asked_at
        from public.site_events
        where event_type = 'chat_query'
          and created_at >= now() - make_interval(days => window_days)
        group by 1, 2
        order by 3 desc, 4 desc
        limit 15
      ) ci
    ), '[]'::jsonb),
    'cert_pipeline', coalesce((
      select jsonb_agg(row_to_json(c))
      from (
        select
          cert_code,
          count(*) filter (where status = 'planned')::int as planned,
          count(*) filter (where status = 'scheduled')::int as scheduled,
          count(*) filter (where status = 'passed')::int as passed
        from public.cert_progress
        group by cert_code
        order by (count(*)) desc
      ) c
    ), '[]'::jsonb),
    'learners', coalesce((
      select jsonb_agg(row_to_json(l))
      from (
        select
          lp.user_id,
          coalesce(lp.display_name, lp.email, left(lp.user_id::text, 8)) as display_name,
          lp.email,
          coalesce(lp.auth_provider, 'email') as auth_provider,
          lp.selected_track_id,
          lp.weekly_hours,
          lp.capstone_status,
          lp.capstone_repo_url,
          lp.last_seen_at,
          lp.created_at,
          (select count(*)::int from public.module_progress mp where mp.user_id = lp.user_id and mp.status = 'completed') as modules_completed,
          (select count(*)::int from public.cert_progress cp where cp.user_id = lp.user_id and cp.status = 'passed') as certs_passed,
          (select count(*)::int from public.help_requests hr where hr.user_id = lp.user_id and hr.status in ('open', 'in_progress')) as open_help
        from public.learner_profiles lp
        order by lp.last_seen_at desc nulls last
        limit 300
      ) l
    ), '[]'::jsonb),
    'help_requests', coalesce((
      select jsonb_agg(row_to_json(h))
      from (
        select
          hr.id,
          hr.user_id,
          coalesce(lp.display_name, lp.email, left(hr.user_id::text, 8)) as learner_name,
          lp.email as learner_email,
          hr.track_id,
          hr.module_id,
          hr.category,
          hr.message,
          hr.status,
          hr.admin_reply,
          hr.created_at,
          hr.resolved_at
        from public.help_requests hr
        left join public.learner_profiles lp on lp.user_id = hr.user_id
        order by (case hr.status when 'open' then 0 when 'in_progress' then 1 else 2 end), hr.created_at desc
        limit 100
      ) h
    ), '[]'::jsonb),
    'milestones', coalesce((
      select jsonb_agg(row_to_json(m))
      from (
        select
          lm.id,
          lm.user_id,
          coalesce(lp.display_name, lp.email, left(lm.user_id::text, 8)) as learner_name,
          lp.email as learner_email,
          lm.track_id,
          lm.title,
          lm.project_url,
          lm.demo_url,
          lm.notes,
          lm.status,
          lm.created_at
        from public.learner_milestones lm
        left join public.learner_profiles lp on lp.user_id = lm.user_id
        order by lm.created_at desc
        limit 100
      ) m
    ), '[]'::jsonb),
    'feedback_items', coalesce((
      select jsonb_agg(row_to_json(fb))
      from (
        select
          id,
          source,
          category,
          track_id,
          rating,
          nps_score,
          coalesce(nullif(learner_name, ''), nullif(learner_email, ''), 'Anonymous Learner') as learner_name,
          learner_email,
          message,
          notify_admin,
          email_dispatched,
          status,
          admin_notes,
          created_at
        from public.learner_feedback
        order by (case status when 'new' then 0 when 'acknowledged' then 1 else 2 end), created_at desc
        limit 100
      ) fb
    ), '[]'::jsonb),
    'audit_logs', coalesce((
      select jsonb_agg(row_to_json(al))
      from (
        select id, actor_email, action, target_id, details, created_at
        from public.admin_audit_logs
        order by created_at desc
        limit 50
      ) al
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;
