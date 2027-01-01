# Content Calendar Visualizer: Instagram Planner

Plan Instagram posts on a calendar (Month / Week / Day / List), preview each post as an Instagram feed card, and see them all in an Instagram-style profile grid. It plans posts only; nothing is published to Instagram.

Built with React, TypeScript, Vite, Tailwind CSS, FullCalendar and Supabase. See [ARCHITECTURE.md](ARCHITECTURE.md) for how it fits together.

## Requirements
- Node.js 20.19+ or 22.12+
- A free [Supabase](https://supabase.com) project
- A Google Cloud project, for Google sign-in
- An email-sending (SMTP) service, for confirmation and password reset emails

## Setup

### 1. Database
In the Supabase SQL Editor:

- **New project:** run `supabase/schema.sql`, then every file in `supabase/migrations/` from `006` to `015`, in order. Skip `002` to `005`.
- **Existing project:** run the files in `supabase/migrations/` that you haven't run yet, in order.

| Migration | What it does |
|---|---|
| `002_google_auth.sql` | Adds sign-in: each post gets an owner. Run once. |
| `003_storage_hardening.sql` | Restricts file listing and upload types |
| `004_performance.sql` | Adds thumbnail columns and an index. Required by the current app. |
| `005_m4v_uploads.sql` | Allows `.m4v` videos |
| `006_username_auth.sql` | Usernames and login rate limiting |
| `007_captcha_attempts.sql` | Failed human checks no longer count as login attempts. Redeploy the `login` function after it. |
| `008_agent.sql` | AI content agent: brand kit, campaigns, post statuses, feedback, Instagram connection and run logs. Required by the Brand and Agent tabs. |
| `009_agent_runs.sql` | Stops the same agent step from running twice at once |
| `010_agent_service_role.sql` | Lets the agent functions read and write the agent tables |
| `011_post_slides.sql` | Stores every image of a carousel post |
| `012_campaign_images.sql` | Lets a plan have uploaded images. Required to create plans. |
| `013_campaign_instructions.sql` | Adds instructions to a plan. Required to create plans. |
| `014_campaign_hook_takeaway.sql` | Adds a hook and main takeaway to a plan. Required to create plans. |
| `015_storage_limit.sql` | Limits each account to 200 MB of uploads in total. The file shows how to give one account more. |

If your project had posts before sign-in existed, run `002`, sign in once, then run the `update ... where user_id is null` statement at the bottom of that file with your email. Then continue with `003` onwards.

### 2. Google sign-in
1. In [Google Cloud Console](https://console.cloud.google.com), create or select a project.
2. **APIs & Services → OAuth consent screen:** choose *External*, fill in the app name and your email, and save. While it's in *Testing*, add your Google account under **Test users**.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application:**
   - **Authorized JavaScript origins:** `http://localhost:5173`
   - **Authorized redirect URIs:** `https://<your-project-ref>.supabase.co/auth/v1/callback`
   - Copy the **Client ID** and **Client secret**.
4. **Supabase → Authentication → Sign In / Providers → Google:** enable it, paste the Client ID and secret, and save.
5. **Supabase → Authentication → URL Configuration:** set **Site URL** to `http://localhost:5173` and add it under **Redirect URLs**.

### 3. Username and password sign-in
1. Deploy the login function:
   ```sh
   npx supabase login
   npx supabase functions deploy login --no-verify-jwt --project-ref <your-project-ref>
   ```
2. In the Supabase dashboard, under **Authentication**:
   - **Providers → Email:** enable it and keep **Confirm email on**. With it off, someone could register with another person's email and gain access to their account.
   - **Providers → Email:** set the minimum password length to **12**. The app's own check can be bypassed; this one can't.
   - **Providers → Email:** turn on **Secure password change**, and **leaked password protection** if your plan has it.
   - **SMTP settings:** add your email service. Supabase's built-in sender is heavily limited and meant for testing only.
3. Recommended, to stop bots: create a free [Cloudflare Turnstile](https://www.cloudflare.com/products/turnstile/) widget. Put its site key in `.env` as `VITE_TURNSTILE_SITE_KEY`, and its secret key in **Authentication → Attack Protection → CAPTCHA**. Do both together, or sign-in fails.

Serve the live site over HTTPS only.

### 4. AI agent with Claude Code (free with a Claude subscription)
This is the default. The app saves the plan, and you run `/plan-posts` in Claude Code, which does the research and writes the ideas with your Claude subscription. No API credit is needed.

1. In the Supabase dashboard, open **Project Settings → API Keys** and copy the **secret** key (`sb_secret_…`), or the legacy `service_role` key.
2. Create `.env.agent.local` in the project root (git ignores it) with your own editor, not in a chat:
   ```sh
   SUPABASE_SERVICE_ROLE_KEY=<the secret key>
   AGENT_USER_EMAIL=<the email you sign in to the app with>
   ```
   The secret key can read and change everything in your project, so keep this file private. The script only touches the data of `AGENT_USER_EMAIL`.
3. To show the **Agent** and **Brand** tabs only to your account, set `VITE_AGENT_OWNER_ID` to your **User UID** (Supabase → **Authentication → Users**) in `.env` and on your host. Use the ID, not your email: `VITE_` values are public in the built site.
4. In the app, fill in the **Brand** tab, then **Agent → New plan**.
5. Open Claude Code in this folder and run `/plan-posts`. Run it again after you give input on ideas.

### 5. AI agent with the Claude API (automatic, needs API credit)
Set `VITE_AGENT_MODE=api` in `.env`, then:

1. Get an Anthropic API key from the [Claude Console](https://platform.claude.com) and store it as a function secret:
   ```sh
   npx supabase secrets set ANTHROPIC_API_KEY=<your key> --project-ref <your-project-ref>
   ```
2. Set who may run the agent. Without this, the functions refuse everyone:
   ```sh
   npx supabase secrets set AGENT_OWNER_EMAIL=<the email you sign in to the app with> --project-ref <your-project-ref>
   ```
3. Deploy the agent functions (they require a signed-in user):
   ```sh
   npx supabase functions deploy agent-research agent-plan agent-revise --project-ref <your-project-ref>
   ```
4. In the app, fill in the **Brand** tab (at least your niche), then open **Agent → New plan**.

Each plan runs Claude Opus 5.5 with web search; the Agent tab shows a rough cost per plan. On Supabase's free plan a function can work for about 150 seconds, which is why a plan is limited to 14 dates.

### 6. Run
```sh
cp .env.example .env   # then fill in the two values from Project Settings → API
npm install
npm run dev
```

Use the publishable (anon) key, never the secret or service-role key.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` | Development server at `http://localhost:5173` |
| `npm run build` | Type check and production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Run oxlint |

## Deploying
`dist/` is a static site that any static host can serve from the root of a domain. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` before building, then add the deployed URL to Google's **Authorized JavaScript origins** and Supabase's **Site URL** and **Redirect URLs**.

`vercel.json` sets the security headers on Vercel. Its `Content-Security-Policy` names this project's Supabase address: **change it if you use another Supabase project**, or the browser will block the app's requests. Any other host needs the same headers set up its own way.

## Usage
- **Accounts:** register with a username, email and password, confirm the email, then log in with the username (or the email) and password. Or continue with Google.
- **Forgot password:** enter your email, then open the link in the same browser.
- **Calendar:** click a date to create a post with a title, caption and image or video. Click a post to preview it; use **Edit** to change or delete it.
- **Uploads:** JPEG, PNG, GIF, WebP or AVIF images, or MP4, M4V, WebM or MOV videos, up to 50 MB each and 200 MB per account. Location and camera details are removed before upload, along with any subtitle or sensor tracks in a video. **WebM videos are the exception** and are uploaded as they are.
- **Profile:** a 3-column grid, newest first. Click a tile to open the post. Name and photo start from your Google account; **Edit profile** overrides them in this browser only.
- **Sign out** with the icon in the top-right corner. It signs out this device only.

> Files are in a public bucket: anyone with a file's exact URL can view it. Only the owner can see their posts, list their files, or upload, change or delete them.

## Troubleshooting
| Symptom | Likely cause |
|---|---|
| "Supabase isn't configured" | `.env` is missing or incomplete. Restart the dev server after editing it. |
| Sign-in fails or returns to the wrong page | The URL is missing from Google or Supabase settings, or your account isn't a test user |
| Username log in says "Something went wrong" | The `login` function isn't deployed, or `006_username_auth.sql` hasn't been run |
| No confirmation or reset email | SMTP isn't set up |
| Saving a post with a file fails with a column error | `004_performance.sql` hasn't been run |
| An `.m4v` upload is rejected by the server | `005_m4v_uploads.sql` hasn't been run |
