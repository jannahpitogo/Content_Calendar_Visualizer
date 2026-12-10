# Content Calendar — Instagram Planner

## Overview
A content-planning dashboard with a calendar (Month / Week / Day / List views). Clicking a date opens a form for a title, description, and an image or video upload. Saved posts appear on the calendar. Clicking a post shows an Instagram-feed-style preview in a side panel. A Profile view shows an Instagram profile layout with the posts in a 3-column grid, arranged by date.

## Decisions
| Topic | Decision |
|---|---|
| Layout reference | Standard Instagram feed post and profile layouts (no reference photo was provided) |
| Frontend | React + Vite + TypeScript, Tailwind CSS |
| Backend / database | **Supabase free tier**: hosted Postgres + file storage, so it works online from any device |
| Calendar views | Month, Week, Day, List/Agenda |
| Profile grid order | Newest date first (latest post top-left, like a real Instagram profile) |
| Auth | None in v1 (single-user app) |

### Supabase free tier limits
- 500 MB database
- 1 GB file storage
- 50 MB max per uploaded file

## Stack
- **React + Vite + TypeScript**, **Tailwind CSS**
- **FullCalendar**: `@fullcalendar/react`, `daygrid`, `timegrid`, `list`, `interaction`
- **@supabase/supabase-js** for the database and file storage
- `date-fns` for date formatting, `lucide-react` for icons

## Supabase Setup (one-time, free account)
> This is the original v1 plan, before sign-in. Do not run the SQL below: it gives everyone full access. Follow the README and `supabase/` instead.

1. Create a free project at supabase.com.
2. Run `supabase/schema.sql` in the SQL Editor:
   ```sql
   create table posts (
     id uuid primary key default gen_random_uuid(),
     title text not null,
     description text,
     post_date date not null,
     media_url text,
     media_path text,
     media_type text check (media_type in ('image','video')),
     created_at timestamptz default now()
   );
   alter table posts enable row level security;
   create policy "public all" on posts for all using (true) with check (true);
   ```
3. Create a **public** Storage bucket named `media` with open read/write policies.
4. Copy `.env.example` to `.env` and fill in:
   ```
   VITE_SUPABASE_URL=...
   VITE_SUPABASE_ANON_KEY=...
   ```

## Project Structure
```
src/
  lib/supabase.ts          Supabase client setup
  lib/posts.ts             listPosts, createPost (upload file → storage → insert row), updatePost, deletePost
  hooks/usePosts.ts        loads and refreshes post state
  components/
    Layout.tsx             top bar with a "Calendar" | "Profile" toggle
    CalendarView.tsx       FullCalendar; dateClick → open form; eventClick → select post; thumbnail in each event
    PostFormModal.tsx      title, description, file input (image/*, video/*) with local preview, date prefilled; edit + delete
    PreviewPanel.tsx       right sidebar; shows InstagramPost for the selected post, or an empty state
    InstagramPost.tsx      IG feed card: avatar + username header, square media (image/video), action icons, likes, "username caption", date
    ProfileView.tsx        IG profile header (avatar, username, post count, followers/following placeholders, bio)
                           + 3-column square grid sorted by post_date (newest first); video tiles show an icon;
                           clicking a tile opens a modal with InstagramPost
  App.tsx                  current view and selected post
supabase/schema.sql
.env.example
```
Profile name, bio, and avatar are editable settings saved in localStorage, which keeps the database simple.

## Behavior
- Dashboard: calendar on the left (~70%), preview panel on the right (~30%); they stack on mobile.
- The view switcher sits in the calendar header: Month (`dayGridMonth`), Week (`timeGridWeek`), Day (`timeGridDay`), List (`listMonth`).
- A date can hold more than one post.
- Uploads are checked: images or videos only, 50 MB max each (the Supabase free-tier per-file limit).
- Deleting a post also deletes its file from storage.

## Verification
1. Run the schema in Supabase, fill in `.env`, then `npm install && npm run dev`.
2. Click a date and submit a post with an image. It appears on the calendar, and clicking it shows the IG preview on the right.
3. Repeat with a video, then switch between the Week, Day, and List views.
4. Open the Profile view. The grid is ordered newest first, and clicking a tile opens the preview.
5. Reload the page. Data is still there (loaded from Supabase), and edit and delete work.
6. `npm run build` passes the type check.
