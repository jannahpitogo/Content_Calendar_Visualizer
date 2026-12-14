-- Run in the Supabase SQL Editor after 011. Safe to run more than once.
-- A plan can come with uploaded images: backgrounds for carousels and other posts, or inspiration.
alter table public.campaigns add column if not exists image_urls text[] not null default '{}';
alter table public.campaigns add column if not exists image_paths text[] not null default '{}';
