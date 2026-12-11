-- FDE Pathfinder: Minimal Zero-Cost Supabase Schema
-- Run in Supabase SQL Editor (Project -> SQL Editor -> New Query)

create table if not exists public.learner_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  selected_track_id text,
  weekly_hours integer not null default 8 check (weekly_hours between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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

alter table public.learner_profiles enable row level security;
alter table public.module_progress enable row level security;
alter table public.cert_progress enable row level security;

-- Row-Level Security Policies: learners can read/write only their own rows
create policy "Users manage own profile"
  on public.learner_profiles
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own module progress"
  on public.module_progress
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own cert progress"
  on public.cert_progress
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);