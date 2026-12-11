-- AI content agent: brand kit, campaigns, post statuses, feedback, Instagram connection and run logs.
-- Run in the Supabase SQL Editor after 007 (new projects: after schema.sql, 006 and 007). Safe to run more than once.
-- Every table belongs to one user, and RLS limits each user to their own rows.

-- 1. Brand kit: one per user. The agent reads it for every post, so text fields have length limits.
create table if not exists public.brand_kits (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  name text not null default '' check (char_length(name) <= 100),
  niche text not null default '' check (char_length(niche) <= 500),
  audience text not null default '' check (char_length(audience) <= 1000),
  voice text not null default '' check (char_length(voice) <= 2000),
  dos text[] not null default '{}' check (cardinality(dos) <= 20),
  donts text[] not null default '{}' check (cardinality(donts) <= 20),
  colors jsonb not null default '{}' check (jsonb_typeof(colors) = 'object'),
  heading_font text not null default 'Inter' check (char_length(heading_font) <= 60),
  body_font text not null default 'Inter' check (char_length(body_font) <= 60),
  logo_url text,
  logo_path text,
  default_hashtags text[] not null default '{}' check (cardinality(default_hashtags) <= 30),
  default_post_time time not null default '18:00',
  time_zone text not null default 'UTC' check (char_length(time_zone) <= 60),
  updated_at timestamptz not null default now()
);
alter table public.brand_kits enable row level security;
drop policy if exists "own brand select" on public.brand_kits;
drop policy if exists "own brand insert" on public.brand_kits;
drop policy if exists "own brand update" on public.brand_kits;
create policy "own brand select" on public.brand_kits for select to authenticated using ((select auth.uid()) = user_id);
create policy "own brand insert" on public.brand_kits for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own brand update" on public.brand_kits for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on table public.brand_kits from anon;
grant select, insert, update on table public.brand_kits to authenticated;

-- 2. Campaigns: one run of the agent over the dates you picked
create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dates date[] not null check (cardinality(dates) between 1 and 31),
  brief text not null default '' check (char_length(brief) <= 4000),
  post_time time,
  status text not null default 'researching'
    check (status in ('researching','planning','concepts_ready','creating','review','done','error')),
  trend_report jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists campaigns_user_idx on public.campaigns (user_id, created_at desc);
alter table public.campaigns enable row level security;
drop policy if exists "own campaigns select" on public.campaigns;
drop policy if exists "own campaigns insert" on public.campaigns;
drop policy if exists "own campaigns delete" on public.campaigns;
create policy "own campaigns select" on public.campaigns for select to authenticated using ((select auth.uid()) = user_id);
create policy "own campaigns insert" on public.campaigns for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own campaigns delete" on public.campaigns for delete to authenticated using ((select auth.uid()) = user_id);
-- Status and results are written by the agent's functions (service role), not the browser
revoke all on table public.campaigns from anon;
grant select, insert, delete on table public.campaigns to authenticated;

-- 3. Posts: agent fields and a status. Nothing reaches Instagram unless you press "Post to Instagram".
alter table public.posts add column if not exists campaign_id uuid references public.campaigns(id) on delete set null;
alter table public.posts add column if not exists status text not null default 'draft';
alter table public.posts add column if not exists concept jsonb;
alter table public.posts add column if not exists caption text;
alter table public.posts add column if not exists hashtags text[] not null default '{}';
alter table public.posts add column if not exists alt_text text;
alter table public.posts add column if not exists template_id text;
alter table public.posts add column if not exists template_fields jsonb;
alter table public.posts add column if not exists scheduled_at timestamptz; -- optional posting-time label only
alter table public.posts add column if not exists ig_media_id text;
alter table public.posts add column if not exists permalink text;
alter table public.posts add column if not exists published_at timestamptz;
alter table public.posts add column if not exists publish_error text;

alter table public.posts drop constraint if exists posts_status_check;
alter table public.posts add constraint posts_status_check
  check (status in ('concept','concept_approved','draft','ready','publishing','published','failed','rejected'));
create index if not exists posts_campaign_idx on public.posts (campaign_id) where campaign_id is not null;

-- 4. Feedback and version history, so the agent doesn't repeat ideas you rejected
create table if not exists public.post_feedback (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  stage text not null check (stage in ('concept','design')),
  author text not null default 'user' check (author in ('user','agent')),
  message text not null default '' check (char_length(message) <= 2000),
  snapshot jsonb,
  created_at timestamptz not null default now()
);
create index if not exists post_feedback_post_idx on public.post_feedback (post_id, created_at);
alter table public.post_feedback enable row level security;
drop policy if exists "own feedback select" on public.post_feedback;
drop policy if exists "own feedback insert" on public.post_feedback;
create policy "own feedback select" on public.post_feedback for select to authenticated using ((select auth.uid()) = user_id);
-- You can only write your own feedback, on your own posts
create policy "own feedback insert" on public.post_feedback for insert to authenticated
  with check (
    (select auth.uid()) = user_id and author = 'user'
    and exists (select 1 from public.posts p where p.id = post_id and p.user_id = (select auth.uid()))
  );
revoke all on table public.post_feedback from anon;
grant select, insert on table public.post_feedback to authenticated;

-- 5. Instagram connection. You can see and remove it; only the `instagram-oauth` function creates it.
create table if not exists public.social_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('instagram')),
  account_id text not null,
  username text not null,
  token_expires_at timestamptz,
  connected_at timestamptz not null default now(),
  primary key (user_id, platform)
);
alter table public.social_accounts enable row level security;
drop policy if exists "own accounts select" on public.social_accounts;
drop policy if exists "own accounts delete" on public.social_accounts;
create policy "own accounts select" on public.social_accounts for select to authenticated using ((select auth.uid()) = user_id);
create policy "own accounts delete" on public.social_accounts for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on table public.social_accounts from anon;
grant select, delete on table public.social_accounts to authenticated;

-- Access tokens: no browser access at all, not even for the owner. Only the functions read them.
create table if not exists public.social_tokens (
  user_id uuid not null,
  platform text not null,
  access_token text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, platform),
  foreign key (user_id, platform) references public.social_accounts(user_id, platform) on delete cascade
);
alter table public.social_tokens enable row level security;
revoke all on table public.social_tokens from anon, authenticated;
grant select, insert, update, delete on table public.social_tokens to service_role;

-- 6. Agent runs: progress and token usage, so you can see what each step costs
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('research','plan','create','revise','publish')),
  campaign_id uuid references public.campaigns(id) on delete cascade,
  post_id uuid references public.posts(id) on delete set null,
  status text not null default 'running' check (status in ('running','done','error')),
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists agent_runs_user_idx on public.agent_runs (user_id, created_at desc);
alter table public.agent_runs enable row level security;
drop policy if exists "own runs select" on public.agent_runs;
create policy "own runs select" on public.agent_runs for select to authenticated using ((select auth.uid()) = user_id);
revoke all on table public.agent_runs from anon;
grant select on table public.agent_runs to authenticated;

-- 7. Live updates in the dashboard while the agent works (RLS still applies)
do $$
declare t text;
begin
  foreach t in array array['campaigns','posts','agent_runs'] loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
