// CORS and JSON replies shared by the agent functions
export const cors = {
  'Access-Control-Allow-Origin': '*', // no cookies are used, so this grants no extra access
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

/** Runs `work` after the reply is sent. Edge Functions stop it at the plan's time limit (150 s on free). */
export function inBackground(work: Promise<unknown>) {
  EdgeRuntime.waitUntil(work)
}
