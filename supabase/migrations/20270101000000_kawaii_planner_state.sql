-- Kawaii Planner: one private JSON document per Supabase user.
-- Apply this migration in the Supabase SQL Editor for your project.
create table if not exists public.kawaii_planner_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.kawaii_planner_state enable row level security;
revoke all on public.kawaii_planner_state from anon;
grant select, insert, update, delete on public.kawaii_planner_state to authenticated;

drop policy if exists "Users manage own kawaii planner" on public.kawaii_planner_state;
create policy "Users manage own kawaii planner"
on public.kawaii_planner_state
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

alter table public.kawaii_planner_state replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.kawaii_planner_state;
exception
  when duplicate_object then null;
end
$$;