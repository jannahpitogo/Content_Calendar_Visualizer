# Content Calendar: Instagram Planner

Plan Instagram posts on a calendar (Month / Week / Day / List), preview each post as an Instagram feed card, and see them all in an Instagram-style profile grid. It plans posts only; nothing is published to Instagram.

Built with React, TypeScript, Vite, Tailwind CSS, FullCalendar and Supabase. See [ARCHITECTURE.md](ARCHITECTURE.md) for how it fits together.

## Requirements
- Node.js 20.19+ or 22.12+
- A free [Supabase](https://supabase.com) project
- A Google Cloud project, for sign-in

## Setup

### 1. Database
In the Supabase SQL Editor:

- **New project:** run `supabase/schema.sql`. That is all; skip the migrations.
- **Existing project:** run the files in `supabase/migrations/` that you haven't run yet, in order.

| Migration | What it does |
|---|---|
| `002_google_auth.sql` | Adds sign-in: each post gets an owner. Run once. |
| `003_storage_hardening.sql` | Restricts file listing and upload types |
| `004_performance.sql` | Adds thumbnail columns and an index. Required by the current app. |
| `005_m4v_uploads.sql` | Allows `.m4v` videos |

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

### 3. Run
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

## Usage
- **Calendar:** click a date to create a post with a title, caption and image or video. Click a post to preview it; use **Edit** to change or delete it.
- **Uploads:** JPEG, PNG, GIF, WebP or AVIF images, or MP4, M4V, WebM or MOV videos, up to 50 MB.
- **Profile:** a 3-column grid, newest first. Click a tile to open the post. Name and photo start from your Google account; **Edit profile** overrides them in this browser only.
- **Sign out** with the icon in the top-right corner.

> Files are in a public bucket: anyone with a file's exact URL can view it. Only the owner can see their posts, list their files, or upload, change or delete them.

## Troubleshooting
| Symptom | Likely cause |
|---|---|
| "Supabase isn't configured" | `.env` is missing or incomplete. Restart the dev server after editing it. |
| Sign-in fails or returns to the wrong page | The URL is missing from Google or Supabase settings, or your account isn't a test user |
| Saving a post with a file fails with a column error | `004_performance.sql` hasn't been run |
| An `.m4v` upload is rejected by the server | `005_m4v_uploads.sql` hasn't been run |
