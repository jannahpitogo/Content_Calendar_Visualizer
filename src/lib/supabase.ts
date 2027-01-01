import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && key)

// A failed sign-in comes back with the reason in the URL. Read it before the client starts.
// Anyone can write such a link, so show our own wording and never the text from the URL.
function readRedirectError() {
  const { search, hash, pathname } = window.location
  const params = [new URLSearchParams(hash.slice(1)), new URLSearchParams(search)]
  const get = (name: string) => params[0].get(name) ?? params[1].get(name)
  const code = get('error_code')
  const reason = get('error')
  if (!code && !reason && !get('error_description')) return null
  window.history.replaceState(null, '', pathname)
  if (code === 'otp_expired') return 'That email link has expired or was already used. Request a new one.'
  if (reason === 'access_denied') return 'Sign-in was cancelled or not allowed.'
  return 'Sign-in failed. Please try again.'
}

/** Cleared at sign-in, so an old message doesn't come back after signing out */
export let redirectError = readRedirectError()

// PKCE keeps session tokens out of the address bar and browser history
export const supabase = createClient(url || 'http://localhost', key || 'missing-key', {
  auth: { flowType: 'pkce' },
})

// An email link only works in the browser that asked for it, which holds the matching secret. Elsewhere the
// client leaves the link unused without an error, so say what happened. This runs before the login screen shows.
const hasCode = () => new URLSearchParams(window.location.search).has('code')
if (hasCode()) {
  supabase.auth.initialize().then(({ error }) => {
    if (!error && !hasCode()) return // signed in
    window.history.replaceState(null, '', window.location.pathname)
    redirectError =
      'This link only works in the browser where you asked for it. Resetting your password? Request a new link here. Confirming your email? That’s done, so just log in.'
  })
}

// Set when the page was opened from a password reset email, and kept in storage so that reloading
// doesn't skip choosing a new password. Listening here, before React renders, means the event can't be missed.
const RECOVERY_KEY = 'content-calendar-recovery'

function readRecovery() {
  try {
    return localStorage.getItem(RECOVERY_KEY)
  } catch {
    return null
  }
}

let recoveringUser = readRecovery()

function setRecoveringUser(id: string | null) {
  recoveringUser = id
  try {
    if (id) localStorage.setItem(RECOVERY_KEY, id)
    else localStorage.removeItem(RECOVERY_KEY)
  } catch {
    // Storage is blocked; the flag then lasts until the page is reloaded
  }
}

supabase.auth.onAuthStateChange((event, session) => {
  if (session) redirectError = null
  if (event === 'PASSWORD_RECOVERY') setRecoveringUser(session?.user.id ?? null)
  if (event === 'SIGNED_OUT') setRecoveringUser(null)
})
export const isRecovering = (userId: string | undefined) => Boolean(userId) && userId === recoveringUser
export const endRecovery = () => setRecoveringUser(null)

export const MEDIA_BUCKET = 'media'
