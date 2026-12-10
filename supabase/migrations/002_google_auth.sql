-- Run this ONCE on an existing project (one that already ran the old schema.sql).
-- It makes every post belong to a signed-in user, and only that user can see or change it.

-- 1. Posts get an owner
alter table public.posts
  add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();

-- 2. Replace the open policy with per-user policies
drop policy if exists "public all" on public.posts;
create policy "own posts select" on public.posts for select to authenticated using (auth.uid() = user_id);
create policy "own posts insert" on public.posts for insert to authenticated with check (auth.uid() = user_id);
create policy "own posts update" on public.posts for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own posts delete" on public.posts for delete to authenticated using (auth.uid() = user_id);

-- 3. Signed-out visitors get no table access
revoke all on table public.posts from anon;
grant select, insert, update, delete on table public.posts to authenticated;

-- 4. Storage: anyone can view files (needed for <img> URLs), but only the owner can
--    upload/replace/delete, and only inside a folder named after their user id.
drop policy if exists "media public insert" on storage.objects;
drop policy if exists "media public update" on storage.objects;
drop policy if exists "media public delete" on storage.objects;
create policy "media own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media own update" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- 5. Existing posts have no owner yet and will be hidden. After you sign in with
--    Google once, give them to your account (replace the email):
--
--    update public.posts
--    set user_id = (select id from auth.users where email = 'you@gmail.com')
--    where user_id is null;
--
--    Files uploaded before this change stay viewable, but deleting one of those
--    posts won't remove its old file (it isn't inside your user folder).
