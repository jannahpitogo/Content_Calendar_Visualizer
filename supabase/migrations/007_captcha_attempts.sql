-- Run in the Supabase SQL Editor after 006, then redeploy the `login` function. Safe to run more than once.
-- A request that fails the human check never reaches the password, so it shouldn't count towards
-- the login limits. Otherwise junk requests could lock people out.

-- Takes back one attempt (only the `login` function can use it)
create or replace function public.forget_login_attempt(p_username text, p_ip text) returns void
language sql security definer set search_path = '' as $$
  delete from public.login_attempts where ctid = (
    select ctid from public.login_attempts
    where username = p_username and ip = p_ip
    order by at desc limit 1 for update skip locked
  )
$$;

revoke all on function public.forget_login_attempt(text, text) from public, anon, authenticated;
grant execute on function public.forget_login_attempt(text, text) to service_role;
