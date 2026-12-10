-- Username and password sign-in. Run in the Supabase SQL Editor after 005. Safe to run more than once.
-- Also needed on a new project, after schema.sql.

-- 1. Usernames. Browsers get no access: rows are written by the trigger below and read by the
--    `login` function, so nobody can list accounts or link a username to an email.
create table if not exists public.usernames (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$')
);
alter table public.usernames enable row level security;
revoke all on table public.usernames from anon, authenticated;
grant select on table public.usernames to service_role;

-- 2. Save the username chosen at registration, in the same transaction as the account
create or replace function public.claim_username() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wanted text := lower(new.raw_user_meta_data ->> 'username');
begin
  if wanted is null then
    return new; -- Google sign-ins have no username
  end if;
  -- A registration that was never confirmed only holds its name for a day
  delete from public.usernames n using auth.users u
    where n.username = wanted and u.id = n.user_id
      and u.email_confirmed_at is null and u.created_at < now() - interval '24 hours';
  insert into public.usernames (user_id, username) values (new.id, wanted);
  return new;
end $$;

drop trigger if exists claim_username on auth.users;
create trigger claim_username after insert on auth.users
  for each row execute function public.claim_username();

-- 3. Lets the registration form say "taken" before submitting. Reveals usernames only.
create or replace function public.username_available(wanted text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.usernames n join auth.users u on u.id = n.user_id
    where n.username = lower(wanted)
      and (u.email_confirmed_at is not null or u.created_at >= now() - interval '24 hours')
  )
$$;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

-- 4. Limits password guessing. Only the `login` function can use it.
create table if not exists public.login_attempts (
  username text not null,
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists login_attempts_username_idx on public.login_attempts (username, at);
create index if not exists login_attempts_ip_idx on public.login_attempts (ip, at);
create index if not exists login_attempts_at_idx on public.login_attempts (at);
alter table public.login_attempts enable row level security;
revoke all on table public.login_attempts from anon, authenticated;

-- Records an attempt and returns true, or returns false if there were too many in 15 minutes
create or replace function public.register_login_attempt(p_username text, p_ip text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  -- One at a time per address and per username, so parallel requests can't slip past the count
  perform pg_advisory_xact_lock(hashtext('login-ip:' || p_ip));
  perform pg_advisory_xact_lock(hashtext('login-name:' || p_username));
  delete from public.login_attempts where at < now() - interval '15 minutes';

  if (select count(*) from public.login_attempts where username = p_username and ip = p_ip) >= 5
    or (select count(*) from public.login_attempts where ip = p_ip) >= 30
    or (select count(*) from public.login_attempts where username = p_username) >= 50
  then
    return false;
  end if;

  insert into public.login_attempts (username, ip) values (p_username, p_ip);
  return true;
end $$;

-- A correct password wipes the slate for that person
create or replace function public.clear_login_attempts(p_username text, p_ip text) returns void
language sql security definer set search_path = '' as $$
  delete from public.login_attempts where username = p_username and ip = p_ip
$$;

revoke all on function public.register_login_attempt(text, text) from public, anon, authenticated;
revoke all on function public.clear_login_attempts(text, text) from public, anon, authenticated;
grant execute on function public.register_login_attempt(text, text) to service_role;
grant execute on function public.clear_login_attempts(text, text) to service_role;
