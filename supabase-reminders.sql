-- Daily reminders. Run once in Supabase: SQL Editor > New query > paste this file > Run. Safe to run again.
-- It adds two small tables and a job that calls the "nudge" function every 15 minutes.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Which devices want a reminder, and when. You can only see and change your own.
create table if not exists public.omt_push (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null check (char_length(endpoint) between 20 and 2000),
  p256dh text not null check (char_length(p256dh) < 200),
  auth text not null check (char_length(auth) < 100),
  tz text not null default 'UTC' check (char_length(tz) < 64),
  at_min int not null default 1140 check (at_min between 0 and 1439),
  last_day date,
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);
alter table public.omt_push enable row level security;
drop policy if exists "omt own devices" on public.omt_push;
create policy "omt own devices" on public.omt_push
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.omt_push from anon;
grant select, insert, update, delete on public.omt_push to authenticated, service_role;

-- The key that signs the notifications. The function makes it on first use. Nobody can read it from the app.
create table if not exists public.omt_push_key (
  id int primary key check (id = 1),
  pub text not null,
  priv jsonb not null
);
alter table public.omt_push_key enable row level security;
revoke all on public.omt_push_key from anon, authenticated;
grant select, insert on public.omt_push_key to service_role;
grant select on public.omt_user_data to service_role;

-- Every 15 minutes. Scheduling the same name again replaces the old job.
select cron.schedule('omt-nudge', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://vzcwnenzftljxqpmadmb.supabase.co/functions/v1/nudge',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  );
$$);
