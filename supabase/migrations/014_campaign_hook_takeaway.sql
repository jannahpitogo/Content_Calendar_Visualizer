-- Run in the Supabase SQL Editor after 013. Safe to run more than once.
-- The hook and main takeaway you give a plan; the agent builds every post from them.
alter table public.campaigns add column if not exists hook text not null default '' check (char_length(hook) <= 300);
alter table public.campaigns add column if not exists takeaway text not null default '' check (char_length(takeaway) <= 1000);
