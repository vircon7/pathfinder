-- FDE Pathfinder: Strategic Learner Analytics, Auth Sync & Admin Console Schema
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
  created_at timestamptz not null default now()
);

alter table public.learner_profiles enable row level security;
alter table public.module_progress enable row level security;
alter table public.cert_progress enable row level security;
alter table public.learner_milestones enable row level security;
alter table public.help_requests enable row level security;
alter table public.admin_users enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users au
    where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin();
$$;

-- Learner & Admin Row-Level Security Policies
drop policy if exists "Users manage own profile" on public.learner_profiles;
create policy "Users manage own profile"
  on public.learner_profiles for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users manage own module progress" on public.module_progress;
create policy "Users manage own module progress"
  on public.module_progress for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own cert progress" on public.cert_progress;
create policy "Users manage own cert progress"
  on public.cert_progress for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own milestones" on public.learner_milestones;
create policy "Users manage own milestones"
  on public.learner_milestones for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users manage own help requests" on public.help_requests;
create policy "Users manage own help requests"
  on public.help_requests for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Admins read admin_users" on public.admin_users;
create policy "Admins read admin_users"
  on public.admin_users for select
  using (public.is_admin());

-- Strategic Admin Snapshot RPC (returns cohort KPIs, funnel stats, learner roster, help queue, and project milestones)
create or replace function public.get_admin_dashboard_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Forbidden: admin privileges required';
  end if;

  select jsonb_build_object(
    'generated_at', now(),
    'summary', (
      select jsonb_build_object(
        'total_learners', (select count(*) from public.learner_profiles),
        'active_7d', (select count(*) from public.learner_profiles where last_seen_at >= now() - interval '7 days'),
        'active_30d', (select count(*) from public.learner_profiles where last_seen_at >= now() - interval '30 days'),
        'activated_learners', (select count(distinct user_id) from public.module_progress where status = 'completed'),
        'total_modules_completed', (select count(*) from public.module_progress where status = 'completed'),
        'open_help_requests', (select count(*) from public.help_requests where status in ('open', 'in_progress')),
        'submitted_projects', (select count(*) from public.learner_milestones where status in ('submitted', 'reviewed'))
      )
    ),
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
          coalesce(mp.track_id, lp.selected_track_id, 'unassigned') as track_id,
          count(distinct coalesce(mp.user_id, lp.user_id))::int as learners,
          count(mp.module_id) filter (where mp.status = 'completed')::int as completed_modules
        from public.learner_profiles lp
        full outer join public.module_progress mp on mp.user_id = lp.user_id
        group by 1
        order by 3 desc, 2 desc
      ) t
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
          (select count(*)::int from public.module_progress mp where mp.user_id = lp.user_id and mp.status = 'completed') as modules_completed,
          (select count(*)::int from public.cert_progress cp where cp.user_id = lp.user_id and cp.status = 'passed') as certs_passed,
          (select count(*)::int from public.help_requests hr where hr.user_id = lp.user_id and hr.status in ('open', 'in_progress')) as open_help
        from public.learner_profiles lp
        order by lp.last_seen_at desc nulls last
        limit 250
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
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

-- To grant yourself admin access, run in Supabase SQL Editor with your sign-in email:
-- insert into public.admin_users (email) values ('your-admin-email@example.com') on conflict do nothing;
