import { createClient, type User } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL')!
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

/**
 * Service-role client: bypasses RLS. Every query made with it must filter by the caller's user id,
 * which comes from `requireUser`, never from the request body.
 */
export const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

/** The signed-in caller, checked with Supabase Auth, or null. */
export async function requireUser(req: Request): Promise<User | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data, error } = await admin.auth.getUser(token)
  return error ? null : data.user
}

/** Calls another agent function as the same user. It replies at once and works in the background. */
export async function callFunction(name: string, authorization: string, body: unknown) {
  const res = await fetch(`${url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${name} answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
}
