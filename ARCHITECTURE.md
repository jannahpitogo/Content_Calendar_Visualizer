# Architecture

Content Calendar is a single-page React app with one small server function. The browser talks directly to Supabase for registration, data and files (username log in goes through the `login` function), so **access control lives in the database and storage policies**, not in the app code.

```mermaid
flowchart LR
  subgraph Browser["Browser (static React app)"]
    UI[Components] --> Hooks[Hooks] --> Lib["lib/ (data access)"]
    Local[(localStorage: profile edits)]
  end
  subgraph Supabase
    Auth[Auth]
    DB[(Postgres: posts)]
    Storage[(Storage: media bucket)]
  end
  Google[Google OAuth]
  Lib --> Auth
  Lib --> DB
  Lib --> Storage
  Auth <--> Google
```

## Stack

React 19, TypeScript, Vite, Tailwind CSS 4, FullCalendar 7, Supabase (`@supabase/supabase-js`), `date-fns`, `lucide-react`. Linting is done with oxlint.

## Source layout

| Path | Responsibility |
|---|---|
| `src/main.tsx` | Mounts the app |
| `src/App.tsx` | Chooses between setup notice, login and workspace; holds workspace state |
| `src/components/Layout.tsx` | Header, Calendar/Profile switch, sign out |
| `src/components/LoginScreen.tsx` | Google sign-in button and sign-in errors |
| `src/components/CalendarView.tsx` | FullCalendar (Month, Week, Day, List) |
| `src/components/PreviewPanel.tsx` | Preview of the selected post |
| `src/components/ProfileView.tsx` | Instagram-style profile, grid and profile editor |
| `src/components/PostFormModal.tsx` | Create, edit and delete a post |
| `src/components/InstagramPost.tsx` | Feed card used by the preview and the profile popup |
| `src/components/Media.tsx` | Image, video or placeholder for a post |
| `src/components/Avatar.tsx` | Profile picture with ring |
| `src/components/ErrorBoundary.tsx` | Fallback if the calendar fails to download or render |
| `src/hooks/useSession.ts` | Current session, sign in, sign out |
| `src/hooks/usePosts.ts` | Post list: load once, then apply local changes |
| `src/hooks/useEscape.ts` | Escape key handling for popups |
| `src/lib/supabase.ts` | Supabase client; reads sign-in errors from the URL |
| `src/lib/posts.ts` | Post queries, file validation, upload and cleanup |
| `src/lib/thumbnail.ts` | Makes small JPEG copies of images in the browser |
| `src/lib/profile.ts` | Profile defaults from Google plus local edits |
| `src/lib/metadata.ts` | Removes location and camera details from images and videos before upload (`isoMetadata.ts` handles MP4, MOV and AVIF) |
| `src/lib/errors.ts` | Reads the message from any kind of error |
| `src/lib/types.ts` | `Post` and `PostInput` |
| `supabase/` | Schema for new projects and migrations for existing ones |

## State

- `App` picks the screen from the session. `Workspace` is keyed by user id, so **changing accounts discards all per-user state**.
- `Workspace` holds the current view, selected post, open form and calendar position (so it survives switching tabs).
- There is no global store; data is passed down as props.
- `usePosts` loads every post once, in pages of up to 1,000. Saves and deletes are applied to that list directly. Changes made on another device appear after a reload.

## Data model

Table `public.posts`:

| Column | Notes |
|---|---|
| `id` | UUID primary key |
| `user_id` | Owner; defaults to `auth.uid()`; rows are removed with the user |
| `title` | Required |
| `description` | Caption, optional |
| `post_date` | Date only, no time or time zone |
| `media_url`, `media_path`, `media_type` | Uploaded file; `media_type` is `image` or `video` |
| `thumb_url`, `thumb_path` | Small image copy; empty for videos and older posts |
| `created_at` | Orders posts that share a date |

Index `posts_user_date_idx` matches the list query.

Files live in the `media` bucket at `<user id>/<random uuid>.<ext>`, with thumbnails at `<user id>/<random uuid>_thumb.jpg`. Names are never reused, so they are cached for a year.

## Security

- **Sign-in:** Google OAuth, or username and password, through Supabase Auth (PKCE flow). Passwords are hashed by Supabase; the app never stores them.
- **Usernames:** `public.usernames` is closed to browsers. `supabase/functions/login` looks up the email on the server, so it is never revealed, and gives the same answer for an unknown username and a wrong password.
- **Guessing:** per 15 minutes, 5 attempts per username and address, 30 per address and 50 per username. Requests that fail the CAPTCHA are not counted. The last one means a determined attacker can temporarily block a username's log in. Email and password calls made straight to Supabase skip these limits and rely on Supabase's own and on CAPTCHA.
- **New passwords:** at least 12 characters and checked against Have I Been Pwned (only 5 characters of a hash are sent). These browser checks can be bypassed; the dashboard's minimum length can't.
- **Posts:** row-level security limits every operation to the owner. Signed-out visitors have no table access.
- **Files:** only the owner can list, upload, replace or delete files in their folder. The bucket is public, so **anyone with a file's exact URL can view it**.
- **Uploads:** 50 MB and an allowed list of image and video types, enforced by the bucket. The browser check in `lib/posts.ts` only gives earlier feedback.
- **Storage limit:** a trigger on `storage.objects` caps each account's uploads at 200 MB, or its `storage_limits` row. It covers every way of uploading; the app only explains it.
- **Image metadata:** location and camera details are stripped from images and videos in the browser, and a file that can't be cleaned is refused. WebM videos are uploaded as they are.
- **Keys:** the app uses the publishable (anon) key, which is safe to ship. Never put a secret or service-role key in a `VITE_` variable.

The allowed types are listed in both `src/lib/posts.ts` and `supabase/`. Change them together.

## Saving a post

```mermaid
sequenceDiagram
  participant F as Post form
  participant P as lib/posts
  participant S as Storage
  participant D as Database
  F->>P: createPost or updatePost
  opt A file was chosen
    P->>S: upload original
    P->>S: upload thumbnail (images only)
  end
  P->>D: insert or update row
  alt Row write is refused
    P->>S: remove the new files
    P-->>F: error
  else Success
    P->>S: remove replaced files (update only)
    P-->>F: saved post
  end
```

If the connection drops during the row write, the new files are kept, because the row may have been saved. Deleting a post removes the row first, then its files. A failed file removal is logged to the console and does not undo the change.

## Loading

The calendar library is downloaded only after sign-in (`lazy` import in `App.tsx`). Grid and calendar images use thumbnails and load lazily; the preview uses the original file.

## Known limitations

- No automated tests.
- Google accounts have no username and can't add one. After setting a password they log in with their email.
- Registering again before confirming keeps the first username.
- Closing the tab mid-upload can leave unused files in storage.
- Deleting a user in Supabase removes their posts but not their files.
- Profile edits are stored in one browser and don't sync between devices.
- Videos and images uploaded before thumbnails existed have no small copy.
- Sign-in returns to the site's origin, so hosting under a sub-path needs a code change.
