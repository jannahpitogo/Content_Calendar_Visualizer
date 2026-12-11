-- Run in the Supabase SQL Editor after 009. Safe to run more than once.
-- The agent's Edge Functions use the service role. Newer Supabase projects don't grant it access to
-- new tables automatically, so without this every agent step fails with "permission denied".
grant select, insert, update, delete on table
  public.brand_kits,
  public.campaigns,
  public.posts,
  public.post_feedback,
  public.social_accounts,
  public.social_tokens,
  public.agent_runs
to service_role;
