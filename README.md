# Content Calendar: Instagram Planner

Plan Instagram posts on a calendar (Month / Week / Day / List), preview each post as an Instagram feed card, and see them all in an Instagram-style profile grid.

## Setup
1. Create a free project at [supabase.com](https://supabase.com).
2. In the SQL Editor, run `supabase/schema.sql`. It creates the `posts` table and a public `media` storage bucket with open policies.
3. `cp .env.example .env`, then fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
4. `npm install && npm run dev`

## Usage
- **Calendar**: click a date to create a post (title, caption, image/video up to 50 MB). Click a post to preview it on the right; use **Edit** there to change or delete it.
- **Profile**: a 3-column grid, newest first. Click a tile to open the post. **Edit profile** sets the username, name, bio and avatar (saved in this browser's localStorage).

> No auth in v1: anyone with your anon key can read and write posts. Don't use it for private content.
