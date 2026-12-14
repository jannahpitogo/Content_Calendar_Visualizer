-- Run in the Supabase SQL Editor after 012. Safe to run more than once.
-- Instructions the agent must follow for a plan (how to write or design the posts).
alter table public.campaigns add column if not exists instructions text not null default '' check (char_length(instructions) <= 4000);
