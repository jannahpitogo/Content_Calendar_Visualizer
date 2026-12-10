// Signs in with a username. The email behind a username is looked up here and never sent to the browser.
// Deploy: supabase functions deploy login --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL')!
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, serviceKey, options)

const cors = {
  'Access-Control-Allow-Origin': '*', // no cookies are used, so this grants no extra access
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

// The same answer for an unknown username and a wrong password
const rejected = () => reply(401, { error: 'invalid_credentials' })

async function emailFor(username: string) {
  const { data, error } = await admin.from('usernames').select('user_id').eq('username', username).maybeSingle()
  if (error) throw error
  if (!data) return null
  const found = await admin.auth.admin.getUserById(data.user_id)
  if (found.error) throw found.error
  return found.data.user.email ?? null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  try {
    const body = await req.json().catch(() => null)
    const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    const captchaToken = typeof body?.captchaToken === 'string' ? body.captchaToken : undefined
    if (!/^[a-z0-9_]{3,20}$/.test(username) || !password || password.length > 72) return rejected()

    const ip =
      req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
    const attempt = await admin.rpc('register_login_attempt', { p_username: username, p_ip: ip })
    if (attempt.error) throw attempt.error
    if (!attempt.data) return reply(429, { error: 'too_many_attempts' })

    // Unknown usernames still go through a password check, so response time doesn't give them away
    const email = (await emailFor(username)) ?? `${crypto.randomUUID()}@example.com`
    const auth = createClient(url, anonKey, options)
    const { data, error } = await auth.auth.signInWithPassword({ email, password, options: { captchaToken } })
    if (error || !data.session) {
      if (error?.status === 429) return reply(429, { error: 'too_many_attempts' })
      if (error?.code === 'captcha_failed') {
        // The password was never checked, so this attempt doesn't count
        const undo = await admin.rpc('forget_login_attempt', { p_username: username, p_ip: ip })
        if (undo.error) console.error('forget_login_attempt failed', undo.error.message)
        return reply(400, { error: 'captcha_failed' })
      }
      return rejected()
    }

    await admin.rpc('clear_login_attempts', { p_username: username, p_ip: ip })
    const { access_token, refresh_token } = data.session
    return reply(200, { access_token, refresh_token })
  } catch (e) {
    console.error('login failed', e instanceof Error ? e.message : e)
    return reply(500, { error: 'server_error' })
  }
})
