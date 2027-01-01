-- Run in the Supabase SQL Editor after 014. Safe to run more than once.
-- Limits how much each account can upload in total: 200 MB, unless storage_limits says otherwise.
-- To give one account a different limit (here 500 MB):
--
--    insert into public.storage_limits (user_id, max_bytes)
--    values ('<User UID>', 500 * 1000 * 1000)
--    on conflict (user_id) do update set max_bytes = excluded.max_bytes;

-- 1. Accounts with their own limit. Browsers get no access, so nobody can raise theirs.
create table if not exists public.storage_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  max_bytes bigint not null check (max_bytes >= 0)
);
alter table public.storage_limits enable row level security;
revoke all on table public.storage_limits from anon, authenticated;

create or replace function public.storage_limit_of(p_folder text) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select max_bytes from public.storage_limits where user_id::text = p_folder), 200 * 1000 * 1000)
$$;
revoke all on function public.storage_limit_of(text) from public, anon, authenticated;

-- 2. Checked for every file, however it is uploaded. Files live in a folder named after the user id.
create or replace function public.enforce_storage_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  folder text := split_part(new.name, '/', 1);
  size bigint := coalesce((new.metadata ->> 'size')::bigint, 0);
  used bigint;
begin
  if new.bucket_id <> 'media' then
    return new;
  end if;
  -- Changes that don't add anything are fine, even for an account that is over its limit
  if tg_op = 'UPDATE' and old.bucket_id = new.bucket_id and split_part(old.name, '/', 1) = folder
    and size <= coalesce((old.metadata ->> 'size')::bigint, 0)
  then
    return new;
  end if;

  -- One at a time per account, so uploads sent together can't slip past the total
  perform pg_advisory_xact_lock(hashtext('storage:' || folder));
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0) into used
    from storage.objects o
    where o.bucket_id = 'media' and split_part(o.name, '/', 1) = folder and o.name <> new.name;

  -- Before a file arrives its size isn't known yet; a full account is stopped here already
  if used + greatest(size, 1) > public.storage_limit_of(folder) then
    raise exception 'storage limit reached' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.enforce_storage_limit() from public, anon, authenticated;

drop trigger if exists enforce_storage_limit on storage.objects;
create trigger enforce_storage_limit before insert or update of bucket_id, name, metadata on storage.objects
  for each row execute function public.enforce_storage_limit();

-- 3. Lets the app explain the limit before uploading. Shows the signed-in user's own numbers only.
create or replace function public.my_storage() returns table (used_bytes bigint, max_bytes bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint from storage.objects o
      where o.bucket_id = 'media' and split_part(o.name, '/', 1) = (select auth.uid())::text),
    public.storage_limit_of((select auth.uid())::text)
$$;
revoke all on function public.my_storage() from public, anon;
grant execute on function public.my_storage() to authenticated;
