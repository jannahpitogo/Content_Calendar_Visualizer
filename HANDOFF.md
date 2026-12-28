# Handoff notes

## Set up on a new device
1. `git clone https://github.com/jannahpitogo/Content_Calendar_Visualizer`
2. `npm install`
3. Copy `.env.example` to `.env` and fill in:
   - `VITE_SUPABASE_URL` (Supabase → Project Settings → API → Project URL)
   - `VITE_SUPABASE_ANON_KEY` (use the **publishable** key; never the secret / service_role key, because `VITE_` vars are bundled into the browser)
   - `VITE_AGENT_MODE=claude-code`
   - `VITE_TURNSTILE_SITE_KEY` (optional)
4. `npm run dev` (http://localhost:5173/). Restart it after any `.env` change.

`.env` is git-ignored, so it never travels with the repo.

## Where things stand
- App builds with `npm run build` (output in `dist/`). It is a static Vite site.
- It is deployed on Cloudflare Workers at `https://content-calendar-visualizer.jovieann213.workers.dev/`.
- Considering Netlify or Vercel for a shorter URL. Either needs no code changes: import the GitHub repo, set the same `VITE_*` environment variables, deploy. A custom domain also removes `workers.dev`.

## Open step: tell auth services about the live URL
Replace `YOUR-URL` with the live address.
- **Supabase** → Authentication → URL Configuration: set **Site URL** to `https://YOUR-URL`; add `https://YOUR-URL/**` and `http://localhost:5173/**` to **Redirect URLs**.
- **Google sign-in** (if used): Google Cloud console → Credentials → OAuth client → **Authorized JavaScript origins** → add `https://YOUR-URL` (no path, no trailing slash). Leave the redirect URI alone.
- **Turnstile** (if used): add the live hostname to the widget's hostname list.
- **Test**: open the live URL in a private window, sign in, create a plan. Sign-in redirecting to `localhost` means the Site URL is wrong; Google `origin_mismatch` means the origin isn't saved yet.

## Gotchas hit this session
- Vite reads `VITE_*` variables at build time only, so hosts need them set before the build, then a redeploy.
- Stopping `npm run dev` from a wrapper can leave the Vite node process holding port 5173. Kill the leftover process before restarting.
