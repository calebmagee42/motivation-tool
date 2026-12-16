-- Organization motivation tool: tables for The Deck's Supabase project.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
-- Every table starts with omt_ so nothing here touches The Deck's own tables.

-- Your own tasks and XP log: one row per user, only that user can read or change it.
create table if not exists public.omt_user_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.omt_user_data enable row level security;
drop policy if exists "omt own data" on public.omt_user_data;
create policy "omt own data" on public.omt_user_data
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.omt_user_data to authenticated;

-- Groups, who is in them, and their shared tasks.
create table if not exists public.omt_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  code text not null unique,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.omt_members (
  group_id uuid not null references public.omt_groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'Player' check (char_length(name) <= 40),
  xp int not null default 0,
  streak int not null default 0,
  last_day date,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create table if not exists public.omt_group_tasks (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.omt_groups (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  done boolean not null default false,
  done_by uuid references auth.users (id) on delete set null,
  done_day date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- True when the signed-in user is in the group (used by the rules below).
create or replace function public.omt_is_member(gid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.omt_members where group_id = gid and user_id = auth.uid());
$$;

alter table public.omt_groups enable row level security;
alter table public.omt_members enable row level security;
alter table public.omt_group_tasks enable row level security;

-- Members see their groups, each other's scores, and the group's tasks.
drop policy if exists "omt see my groups" on public.omt_groups;
create policy "omt see my groups" on public.omt_groups for select using (public.omt_is_member(id));
drop policy if exists "omt see group members" on public.omt_members;
create policy "omt see group members" on public.omt_members for select using (public.omt_is_member(group_id));
drop policy if exists "omt update own score" on public.omt_members;
create policy "omt update own score" on public.omt_members for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "omt leave group" on public.omt_members;
create policy "omt leave group" on public.omt_members for delete using (auth.uid() = user_id);
drop policy if exists "omt group tasks" on public.omt_group_tasks;
create policy "omt group tasks" on public.omt_group_tasks for all using (public.omt_is_member(group_id)) with check (public.omt_is_member(group_id));

grant select on public.omt_groups to authenticated;
grant select, delete on public.omt_members to authenticated;
-- Only score columns can change, so nobody can move themselves into a group without its code.
grant update (name, xp, streak, last_day) on public.omt_members to authenticated;
grant select, insert, update, delete on public.omt_group_tasks to authenticated;

-- Make a group (you join it) and get its 6-character join code.
create or replace function public.omt_create_group(p_name text, p_display text)
returns public.omt_groups language plpgsql security definer set search_path = '' as $$
declare g public.omt_groups; c text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(trim(coalesce(p_name, ''))) = 0 then raise exception 'Give the group a name'; end if;
  loop
    c := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.omt_groups where code = c);
  end loop;
  insert into public.omt_groups (name, code, created_by) values (left(trim(p_name), 60), c, auth.uid()) returning * into g;
  insert into public.omt_members (group_id, user_id, name) values (g.id, auth.uid(), left(coalesce(nullif(trim(p_display), ''), 'Player'), 40));
  return g;
end;
$$;

-- Join a group with its code.
create or replace function public.omt_join_group(p_code text, p_display text)
returns public.omt_groups language plpgsql security definer set search_path = '' as $$
declare g public.omt_groups;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into g from public.omt_groups where code = upper(trim(p_code));
  if g.id is null then raise exception 'No group has that code'; end if;
  insert into public.omt_members (group_id, user_id, name)
    values (g.id, auth.uid(), left(coalesce(nullif(trim(p_display), ''), 'Player'), 40))
    on conflict (group_id, user_id) do nothing;
  return g;
end;
$$;

revoke execute on function public.omt_is_member(uuid) from public, anon;
revoke execute on function public.omt_create_group(text, text) from public, anon;
revoke execute on function public.omt_join_group(text, text) from public, anon;
grant execute on function public.omt_is_member(uuid) to authenticated;
grant execute on function public.omt_create_group(text, text) to authenticated;
grant execute on function public.omt_join_group(text, text) to authenticated;
