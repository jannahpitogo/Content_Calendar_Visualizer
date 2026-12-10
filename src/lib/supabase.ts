import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && key)

// A failed sign-in comes back with the reason in the URL. Read it before the client starts.
function readRedirectError() {
  const { search, hash, pathname } = window.location
  const message =
    new URLSearchParams(hash.slice(1)).get('error_description') ?? new URLSearchParams(search).get('error_description')
  if (message) window.history.replaceState(null, '', pathname)
  return message
}

export const redirectError = readRedirectError()

// PKCE keeps session tokens out of the address bar and browser history
export const supabase = createClient(url || 'http://localhost', key || 'missing-key', {
  auth: { flowType: 'pkce' },
})

// Set when the page was opened from a password reset email. Listening here, before React
// renders, means the event can't be missed.
let recovering = false
supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') recovering = true
  if (event === 'SIGNED_OUT') recovering = false
})
export const isRecovering = () => recovering
export const endRecovery = () => {
  recovering = false
}

export const MEDIA_BUCKET = 'media'
