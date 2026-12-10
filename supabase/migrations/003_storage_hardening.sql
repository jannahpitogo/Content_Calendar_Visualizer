-- Run in the Supabase SQL Editor after 002_google_auth.sql. Safe to run more than once.

-- 1. Stop anyone from listing other people's files. Public URLs still work because the
--    bucket is public. Owners keep read access, which deleting a file requires.
drop policy if exists "media public read" on storage.objects;
drop policy if exists "media own read" on storage.objects;
create policy "media own read" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- 2. Enforce file types on the server (keep in sync with src/lib/posts.ts).
--    Files already uploaded are not affected.
update storage.buckets
set allowed_mime_types = array[
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif',
  'video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'
]
where id = 'media';

-- 3. Signed-out visitors get no table access
revoke all on table public.posts from anon;

-- 4. Require an owner on every post. Skipped while ownerless posts remain: assign them
--    (see the end of 002_google_auth.sql), then run this file again.
do $$
begin
  if exists (select 1 from public.posts where user_id is null) then
    raise warning 'posts.user_id left nullable: some posts have no owner';
  else
    alter table public.posts alter column user_id set not null;
  end if;
end $$;
