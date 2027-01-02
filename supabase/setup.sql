-- Kawaii Planner: one private JSON document per Supabase Auth user.
-- Run once in Supabase Dashboard -> SQL Editor -> New query.

create table if not exists public.planner_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  device_id text not null default '',
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

alter table public.planner_state enable row level security;

-- Auto-grants for new Data API tables may be disabled in this project.
revoke all on table public.planner_state from public, anon, authenticated;
grant usage on schema public to authenticated;
grant select, insert, update on table public.planner_state to authenticated;

drop policy if exists "Users can read their planner state" on public.planner_state;
drop policy if exists "Users can create their planner state" on public.planner_state;
drop policy if exists "Users can update their planner state" on public.planner_state;

create policy "Users can read their planner state"
  on public.planner_state for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their planner state"
  on public.planner_state for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their planner state"
  on public.planner_state for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.kawaii_planner_touch_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke all on function public.kawaii_planner_touch_updated_at() from public, anon, authenticated;

drop trigger if exists kawaii_planner_touch_updated_at on public.planner_state;
create trigger kawaii_planner_touch_updated_at
  before update on public.planner_state
  for each row execute function public.kawaii_planner_touch_updated_at();

-- Realtime broadcasts row changes to other signed-in devices.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'planner_state'
     ) then
    alter publication supabase_realtime add table public.planner_state;
  end if;
end;
$$;
-- Restrict direct API execution of the optional project-wide RLS event trigger.
-- The postgres-owned event trigger continues to run on DDL; public API roles
-- do not need to invoke this SECURITY DEFINER function directly.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end;
$$;
