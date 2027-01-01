import { FunctionsHttpError } from '@supabase/supabase-js'
import { checkNewPassword } from './password'
import { supabase } from './supabase'

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/

const TRY_LATER = 'Too many attempts. Wait 15 minutes and try again.'
const FAILED = 'Something went wrong. Please try again.'

function explain(error: { status?: number; code?: string; message: string }) {
  if (error.status === 429) return TRY_LATER
  if (error.code === 'captcha_failed') return 'The human check failed. Please try again.'
  if (error.code === 'weak_password' || error.code === 'same_password') return error.message
  return FAILED
}

/** Each function returns an error message, or null on success. */
/** `username` can also be the account's email: accounts made with Google have no username. */
export async function logIn(username: string, password: string, captchaToken?: string) {
  const { data, error } = await supabase.functions.invoke('login', { body: { username, password, captchaToken } })
  if (error) {
    const status = error instanceof FunctionsHttpError ? (error.context as Response).status : 0
    if (status === 401) return 'Wrong username, email or password.'
    if (status === 403) return 'Your email isn’t confirmed yet. Click the link in the confirmation email, then log in.'
    if (status === 429) return TRY_LATER
    if (status === 400) return 'The human check failed. Please try again.'
    return FAILED
  }
  const session = await supabase.auth.setSession(data)
  return session.error ? FAILED : null
}

export async function register(username: string, email: string, password: string, captchaToken?: string) {
  const name = username.trim().toLowerCase()
  if (!USERNAME_PATTERN.test(name)) return 'Username: 3–20 letters, numbers or underscores.'
  const weak = await checkNewPassword(password, name)
  if (weak) return weak

  const free = await supabase.rpc('username_available', { wanted: name })
  if (free.error) return FAILED
  if (!free.data) return 'That username is taken.'

  // If the email already has an account, Supabase reports success without saying so
  const { error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { username: name }, emailRedirectTo: window.location.origin, captchaToken },
  })
  return error ? explain(error) : null
}

export async function requestPasswordReset(email: string, captchaToken?: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin,
    captchaToken,
  })
  return error ? explain(error) : null
}

export async function setNewPassword(password: string) {
  const weak = await checkNewPassword(password)
  if (weak) return weak
  const { error } = await supabase.auth.updateUser({ password })
  if (error) return explain(error)
  // Anyone else holding a session for this account is signed out
  await supabase.auth.signOut({ scope: 'others' })
  return null
}
