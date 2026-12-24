-- 20261215190000_study_tasks.sql
-- Personal study to-do list. Owner-scoped RLS: a task is only ever visible to
-- the signed-in user who created it.
--
-- Additive only. Safe to re-run. Never drop existing data.

create table if not exists public.study_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  notes text check (notes is null or char_length(notes) <= 2000),
  subject text not null default 'General' check (char_length(subject) <= 80),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_date date,
  completed boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_study_tasks_user_due
  on public.study_tasks(user_id, completed, due_date);

alter table public.study_tasks enable row level security;

drop policy if exists "select_own_study_tasks" on public.study_tasks;
create policy "select_own_study_tasks" on public.study_tasks
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "insert_own_study_tasks" on public.study_tasks;
create policy "insert_own_study_tasks" on public.study_tasks
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "update_own_study_tasks" on public.study_tasks;
create policy "update_own_study_tasks" on public.study_tasks
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "delete_own_study_tasks" on public.study_tasks;
create policy "delete_own_study_tasks" on public.study_tasks
  for delete to authenticated
  using (user_id = auth.uid());

grant select, insert, update, delete on public.study_tasks to authenticated;
