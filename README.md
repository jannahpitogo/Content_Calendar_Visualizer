# Content Calendar: Instagram Planner

Plan Instagram posts on a calendar (Month / Week / Day / List), preview each post as an Instagram feed card, and see them all in an Instagram-style profile grid.

## Setup
1. Create a free project at [supabase.com](https://supabase.com).
2. In the SQL Editor, run `supabase/schema.sql`. It creates the `posts` table and a public `media` storage bucket, with access limited to each file's and post's owner.
3. `cp .env.example .env`, then fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
4. `npm install && npm run dev`

## Google sign-in setup
Each account signs in with Google and only sees its own posts.

1. **Google Cloud Console** → [console.cloud.google.com](https://console.cloud.google.com) → create/select a project.
2. **APIs & Services → OAuth consent screen**: choose *External*, fill in app name + your email, save. While it's in *Testing*, add your Google account under **Test users**.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → *Web application*.
   - **Authorized JavaScript origins**: `http://localhost:5173` (plus your deployed URL later)
   - **Authorized redirect URIs**: `https://<your-project-ref>.supabase.co/auth/v1/callback`
   - Copy the **Client ID** and **Client secret**.
4. **Supabase → Authentication → Sign In / Providers → Google**: enable it, paste the Client ID and secret, save.
5. **Supabase → Authentication → URL Configuration**: set **Site URL** to `http://localhost:5173` and add it under **Redirect URLs** (add your deployed URL too when you have one).
6. Database:
   - **New project**: run `supabase/schema.sql`.
   - **Existing project** (set up before sign-in existed): run `supabase/migrations/002_google_auth.sql`, sign in once, then run the `update ... where user_id is null` statement at the bottom of that file with your email to keep your old posts. Then run `supabase/migrations/003_storage_hardening.sql` and `supabase/migrations/004_performance.sql`.

## Usage
- **Calendar**: click a date to create a post (title, caption, JPEG/PNG/GIF/WebP/AVIF image or MP4/WebM/MOV video up to 50 MB). Click a post to preview it on the right; use **Edit** there to change or delete it.
- **Profile**: a 3-column grid, newest first. Click a tile to open the post. Name and photo start from your Google account; **Edit profile** overrides them (saved per account in this browser's localStorage).
- **Sign out** with the icon in the top-right corner.

> Uploaded images/videos are in a public bucket: anyone with a file's exact URL can view it, but only the owner can list posts, upload, edit or delete.
