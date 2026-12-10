-- Fresh setup (new Supabase project): run this, then migrations/006_username_auth.sql.
-- Existing projects: run the files in migrations/ instead.

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  description text,
  post_date date not null,
  media_url text,
  media_path text,
  media_type text check (media_type in ('image','video')),
  thumb_url text,
  thumb_path text,
  created_at timestamptz default now()
);

create index if not exists posts_user_date_idx
  on public.posts (user_id, post_date desc, created_at desc, id);

alter table public.posts enable row level security;
create policy "own posts select" on public.posts for select to authenticated using ((select auth.uid()) = user_id);
create policy "own posts insert" on public.posts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own posts update" on public.posts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own posts delete" on public.posts for delete to authenticated using ((select auth.uid()) = user_id);

-- Newer Supabase projects don't expose new tables to the API automatically
revoke all on table public.posts from anon;
grant select, insert, update, delete on table public.posts to authenticated;

-- Public storage bucket for uploads (50 MB per file)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 52428800, array[
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif',
  'video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'
])
on conflict (id) do update set allowed_mime_types = excluded.allowed_mime_types;

-- Files are viewable by URL (public bucket); only the owner can list or write inside their <user id>/ folder
create policy "media own read" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media own update" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
