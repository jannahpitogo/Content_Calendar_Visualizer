-- Fresh setup (new Supabase project). Existing projects: run migrations/002_google_auth.sql instead.

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  description text,
  post_date date not null,
  media_url text,
  media_path text,
  media_type text check (media_type in ('image','video')),
  created_at timestamptz default now()
);

alter table public.posts enable row level security;
create policy "own posts select" on public.posts for select to authenticated using (auth.uid() = user_id);
create policy "own posts insert" on public.posts for insert to authenticated with check (auth.uid() = user_id);
create policy "own posts update" on public.posts for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own posts delete" on public.posts for delete to authenticated using (auth.uid() = user_id);

-- Newer Supabase projects don't expose new tables to the API automatically
grant select, insert, update, delete on table public.posts to authenticated;

-- Public storage bucket for uploads (50 MB per file)
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', true, 52428800)
on conflict (id) do nothing;

-- Anyone can view files; only the owner can write inside their own <user id>/ folder
create policy "media public read" on storage.objects for select using (bucket_id = 'media');
create policy "media own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media own update" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
