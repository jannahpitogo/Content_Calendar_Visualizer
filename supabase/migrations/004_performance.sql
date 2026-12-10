-- Run in the Supabase SQL Editor after 003, BEFORE using the app version that makes
-- thumbnails (it saves to the new columns). Safe to run more than once.

-- 1. Small copies of images for the calendar and profile grid
alter table public.posts add column if not exists thumb_url text;
alter table public.posts add column if not exists thumb_path text;

-- 2. Matches how the app reads posts
create index if not exists posts_user_date_idx
  on public.posts (user_id, post_date desc, created_at desc, id);

-- 3. (select auth.uid()) is evaluated once per query instead of once per row
alter policy "own posts select" on public.posts using ((select auth.uid()) = user_id);
alter policy "own posts insert" on public.posts with check ((select auth.uid()) = user_id);
alter policy "own posts update" on public.posts
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "own posts delete" on public.posts using ((select auth.uid()) = user_id);
alter policy "media own read" on storage.objects
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "media own insert" on storage.objects
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "media own update" on storage.objects
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "media own delete" on storage.objects
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
