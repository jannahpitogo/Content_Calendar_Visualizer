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

export const supabase = createClient(url || 'http://localhost', key || 'missing-key')

export const MEDIA_BUCKET = 'media'
