import { admin } from './supabase.ts'
import type { Usage } from './claude.ts'

type Kind = 'research' | 'plan' | 'create' | 'revise' | 'publish'

/** A run that hasn't finished after this long was stopped by the time limit. */
const STALE_MINUTES = 10

export class BusyError extends Error {
  constructor() {
    super('The agent is already working on this.')
  }
}

/**
 * Records a run. Only one run at a time per campaign (or per post, for revisions): a unique index
 * enforces it, so a double click can't start the same work twice.
 */
export async function startRun(userId: string, kind: Kind, campaignId: string, postId: string | null = null) {
  const cutoff = new Date(Date.now() - STALE_MINUTES * 60_000).toISOString()
  let stale = admin
    .from('agent_runs')
    .update({ status: 'error', error: 'Stopped: took longer than the time limit.', finished_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('status', 'running')
    .lt('created_at', cutoff)
  stale = postId ? stale.eq('post_id', postId) : stale.eq('campaign_id', campaignId).is('post_id', null)
  await stale

  const { data, error } = await admin
    .from('agent_runs')
    .insert({ user_id: userId, kind, campaign_id: campaignId, post_id: postId })
    .select('id')
    .single()
  if (error?.code === '23505') throw new BusyError()
  if (error) throw error
  return data.id as string
}

export async function finishRun(id: string, usage: Usage, error?: string) {
  const { error: dbError } = await admin
    .from('agent_runs')
    .update({
      status: error ? 'error' : 'done',
      error: error ?? null,
      input_tokens: usage.input,
      output_tokens: usage.output,
      finished_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (dbError) console.error('finishRun failed', dbError.message)
}
