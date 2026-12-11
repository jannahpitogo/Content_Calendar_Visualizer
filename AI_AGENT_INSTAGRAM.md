# Plan: AI content agent + approval dashboard (extending Content_Calendar)

## Context
You want an agent that **researches trends → plans content for the dates you choose → creates the posts (branded template designs + captions) → waits for your approval or feedback in a dashboard → puts the finished posts on the Content Calendar, where you press a button to post each one to Instagram**. Nothing is posted automatically. More platforms come later.

Your decisions:
- Extend `Content_Calendar` (React 19 + Vite + Tailwind 4 + Supabase, which already has sign-in, the calendar, Instagram previews and media storage).
- Instagram only for now, built so other platforms can be added later.
- Use Instagram's own API directly.
- Designs come from branded templates plus captions (no AI-generated images).

Project root: `/Users/m1/Desktop/Projects&Portfolio/Content_Calendar` (the empty `Content_Maker_Agent` folder is not used).

## Architecture (recommended approach)
- **The agent is a fixed workflow, not a free-roaming agent.** Code runs the stages and Claude does the thinking at each one. This fits approval gates best and runs on the Supabase you already have. Each stage is a **Supabase Edge Function** (Deno, `npm:@anthropic-ai/sdk`) that calls the Claude Messages API with model `claude-opus-5-5`, `thinking: {type: "adaptive"}` and an explicit `output_config.effort` (Opus 5.5 defaults to `medium`). It also sends server-side `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) and checks `stop_reason` for `refusal` and `max_tokens`. Claude Managed Agents could host the agent loop instead, but it is not needed here.
- **Long-running work:** a function records a `run` row, replies immediately, and does the work in `EdgeRuntime.waitUntil(...)`. It writes progress and results to the database, and the dashboard follows along through Supabase Realtime. Claude calls use streaming with `.finalMessage()`.
- **Secrets stay on the server:** `ANTHROPIC_API_KEY`, `IG_APP_ID`, `IG_APP_SECRET` and the Instagram tokens live in Supabase secrets or in a table the browser cannot read. The browser keeps using only the anon key, as now.
- **Designs are rendered in the browser:** the template is a React component, so the preview you approve is exactly the image that gets posted. When you approve, `html-to-image` turns it into a 1080×1350 JPEG, which is uploaded through the existing `store()`/upload path in `src/lib/posts.ts`. Instagram needs a public JPEG URL, and the `media` bucket is already public.
- **You post with a button, not a timer:** the app stays connected to your Instagram account, but nothing is published until you press **Post to Instagram** on a post in the calendar. That calls the `publish-post` function, which publishes it right away. Instagram's API can't save to your Instagram drafts, so the calendar is where the drafts live. No cron job is needed.

## Pipeline and approval gates
1. **Brief:** you pick dates on the calendar (multi-select), then add goals, themes or notes and the posting time.
2. **Research** (`agent-research`): Claude with `web_search_20260318` (`max_uses` ≈ 8) looks at trends for your niche and audience in your brand kit. Output: a trend report with source links.
3. **Plan** (`agent-plan`): a second call uses structured output (`output_config.format`, a JSON schema) to turn the report into one **concept** per date: hook, angle, format (single image or carousel), template choice and the reason behind it. This is a separate call because citations from web search can't be combined with structured output.
   → **Gate 1: approve concepts.** For each one: Approve / Reject / "Give input" (your feedback regenerates just that concept).
4. **Create** (`agent-create`): for each approved concept, structured output gives the caption, hashtags, alt text and **template field values** (headline, subtext, slide texts, CTA). It follows the brand voice and any feedback.
   → **Gate 2: approve designs and captions.** You see the live template preview in the existing `InstagramPost` card. You can edit the text inline, switch template or colors, or send feedback to regenerate. Approving renders the JPEG, uploads it and puts the post on its calendar date as **ready**.
5. **Post** (`publish-post`): you open a ready post on the calendar and press **Post to Instagram**, then confirm. It creates the Instagram media container, then calls `media_publish`, then stores `ig_media_id` and the permalink. On failure it records the error, the post shows as *failed*, and the button changes to **Try again**.

Every regeneration keeps a history of past versions and your feedback, and the agent receives that history so it doesn't repeat rejected ideas.

## Database (new migration `supabase/migrations/008_agent.sql`; mirror it into `schema.sql`)
All tables have RLS limited to the owner, using the same policy style as `posts`.
- `brand_kits` (one per user): name, niche, audience, voice/tone, do/don't lists, colors (json), fonts, `logo_path`, default hashtags, default post time, time zone.
- `campaigns`: dates (`date[]`), brief notes, status (`researching | planning | concepts_ready | creating | review | done | error`), `trend_report` json with sources, error.
- `posts` (extend the table that already exists so the calendar and profile grid keep working): add `campaign_id`, `status` (`concept | concept_approved | draft | ready | publishing | published | failed | rejected`), `concept` json, `caption`, `hashtags text[]`, `alt_text`, `template_id`, `template_fields` json, `scheduled_at timestamptz` (optional, only a posting-time label), `ig_media_id`, `permalink`, `published_at`, `publish_error`. Today's manual posts become `status = 'draft'`, and nothing is published unless you press the button.
- `post_feedback`: post_id, stage, author (`user|agent`), message, snapshot json, created_at.
- `social_accounts`: platform, ig_user_id, username, `token_expires_at`. Tokens go in a separate `social_tokens` table with **no grants to anon/authenticated**, so only the service role (Edge Functions) can read them.
- `agent_runs`: kind, campaign/post id, status, token usage, error. This gives you cost visibility.

## Edge Functions (`supabase/functions/`, reusing the CORS/`reply` pattern from `login/index.ts`)
- `_shared/claude.ts`: Anthropic client, model constant, `callStructured(schema, …)`, refusal/max_tokens handling, usage logging to `agent_runs`.
- `_shared/schemas.ts`: JSON schemas for the trend report, concept list and post content.
- `_shared/auth.ts`: checks the caller's JWT and loads their brand kit with the user's own client, so RLS still applies.
- `agent-research`, `agent-plan`, `agent-create`, `agent-revise` (one post plus feedback, for either stage).
- `instagram-oauth`: "Instagram API with Instagram Login" (scopes `instagram_business_basic`, `instagram_business_content_publish`). It exchanges the code for a long-lived (60-day) token and saves it.
- `publish-post`: called when you press **Post to Instagram** (single image now, carousel through container children).
  - Checks that you're signed in, own the post, and that it is `ready` or `failed`.
  - Locks the post by setting `publishing` in one conditional update, so a double-click can't post twice.
  - Checks Instagram's `content_publishing_limit` first and returns a clear message if you've hit 100 posts in 24 hours.
  - For videos and Reels, waits until the container status is `FINISHED` before calling `media_publish`.
  - On success saves `ig_media_id`, `permalink`, `published_at` and sets `published`; on failure saves `publish_error` and sets `failed`.
  - Renews the Instagram token when it has less than 7 days left.
- Platforms are behind a small `Publisher` interface (`publish(post, account)`), so TikTok or LinkedIn can be added later.

## Frontend (`src/`)
- `components/Layout.tsx`: add the tabs **Agent** (approval inbox with a pending-count badge), **Brand**, and **Settings** next to Calendar and Profile.
- New views:
  - `AgentView.tsx`: campaigns list, "New plan" button and a live run status.
  - `NewCampaignModal.tsx`: date multi-select, brief and time.
  - `ApprovalQueue.tsx`, `ConceptCard.tsx`, `DesignReview.tsx`: approve, reject, edit and give input.
  - `BrandKitView.tsx`: colors, fonts, logo upload, voice.
  - `SettingsView.tsx`: Connect Instagram and connection status.
- `src/templates/`: 4–5 branded template components (Quote, Tip/List, Announcement, Carousel slide, Before/After), each 1080×1350 and driven by `brandKit` + `template_fields`. Also a `registry.ts` that lists each template's fields, so the agent knows what text to write.
- `lib/agent.ts` (`supabase.functions.invoke` wrappers, including `publishPost(postId)`), `lib/render.ts` (`html-to-image` → JPEG → existing upload), `lib/campaigns.ts`, `lib/brand.ts`, and `hooks/useCampaign.ts` (Realtime subscription).
- `PreviewPanel.tsx`: a **Post to Instagram** button on ready and failed posts, with a confirm step ("Post this to @username now?"), a spinner while publishing, then a **View on Instagram** link or the error with **Try again**. If Instagram isn't connected, the button reads **Connect Instagram first** and opens Settings. Also a quick Approve action for drafts.
- `CalendarView.tsx`: color-code posts by status (draft, ready, published, failed).
- `Layout.tsx`: a "Ready to post today" count as an in-app reminder.
- `lib/types.ts`: extend `Post`, and add `Campaign`, `BrandKit` and `PostStatus`.

## Build order
1. Migration, types, Brand kit view.
2. Research and plan functions, plus the Agent view with Gate 1.
3. Templates, the create/revise functions, Gate 2 and rendering/upload.
4. Instagram connection, the `publish-post` function, the Post to Instagram button and statuses on the calendar.
5. Docs: update README setup (Anthropic key, Meta app) and ARCHITECTURE.md.

## Setup you'll need to do
- An Instagram **Business or Creator** account, and a Meta developer app with the Instagram product added. In development mode you can publish to your own account without app review.
- An Anthropic API key: `ant auth login` for local testing, or create a key in the Console. Set it with `supabase secrets set ANTHROPIC_API_KEY=…`.
- Note: Supabase's free plan limits Edge Function background time (about 150 s). Research effort and `max_uses` are tuned to fit. If runs time out, the fix is the paid plan (400 s) or splitting research into smaller calls.

## Verification
1. `npm run build` and `npm run lint` pass. Run the migration on the Supabase project, deploy the functions, and serve them locally with `supabase functions serve`.
2. Fill in the brand kit, pick 3 dates and start a plan. The status moves through researching → planning → concepts_ready, and the trend report shows its sources.
3. Reject one concept with feedback. Only that concept regenerates, and the new version reflects the feedback.
4. Approve the concepts. Drafts appear with template previews. Edit a caption, then approve. A JPEG appears in storage, and the post shows as *ready* on the calendar.
5. Open a ready post on the calendar and press **Post to Instagram**. It appears on the test account, and the post shows *published* with a working **View on Instagram** link.
6. Double-click the button: only one Instagram post is created.
7. Break the token and press the button: the post shows *failed* with the error and **Try again**. Fix the token, and retrying works.
8. Disconnect Instagram: the button reads **Connect Instagram first**.
9. Check RLS: a second user can't see the first user's campaigns, and `social_tokens` can't be read with the anon key.
