-- Posts table
create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  post_date date not null,
  media_url text,
  media_path text,
  media_type text check (media_type in ('image','video')),
  created_at timestamptz default now()
);

alter table posts enable row level security;
create policy "public all" on posts for all using (true) with check (true);

-- Newer Supabase projects don't expose new tables to the API automatically
grant select, insert, update, delete on table public.posts to anon, authenticated;

-- Public storage bucket for uploads (50 MB per file)
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', true, 52428800)
on conflict (id) do nothing;

create policy "media public read"   on storage.objects for select using (bucket_id = 'media');
create policy "media public insert" on storage.objects for insert with check (bucket_id = 'media');
create policy "media public update" on storage.objects for update using (bucket_id = 'media');
create policy "media public delete" on storage.objects for delete using (bucket_id = 'media');
