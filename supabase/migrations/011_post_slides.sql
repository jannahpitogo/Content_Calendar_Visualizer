-- Run in the Supabase SQL Editor after 010. Safe to run more than once.
-- Carousel posts have several images. media_url/media_path keep the first (the cover), so the
-- calendar and preview work unchanged; these hold every slide in order, cover included.
alter table public.posts add column if not exists slide_urls text[] not null default '{}';
alter table public.posts add column if not exists slide_paths text[] not null default '{}';
