-- Run in the Supabase SQL Editor after 008. Safe to run more than once.
-- At most one running agent step per campaign, and one running revision per post,
-- so a double click can't start (and pay for) the same work twice.
create unique index if not exists agent_runs_one_per_campaign
  on public.agent_runs (campaign_id) where status = 'running' and post_id is null;
create unique index if not exists agent_runs_one_per_post
  on public.agent_runs (post_id) where status = 'running' and post_id is not null;
