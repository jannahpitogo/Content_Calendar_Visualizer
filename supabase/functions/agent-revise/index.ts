// Redoes one post idea using your feedback. Earlier versions and feedback are kept and shown to the agent.
// Deploy: supabase functions deploy agent-revise
import { brandBrief, loadBrandKit, today } from '../_shared/brand.ts'
import { AgentError, callStructured, failureMessage, type Usage } from '../_shared/claude.ts'
import { cleanConcept, type Concept, CONCEPT_RULES, CONCEPT_SCHEMA, rejectedIdeas, trendSection } from '../_shared/concepts.ts'
import { cors, inBackground, isUuid, reply } from '../_shared/http.ts'
import { BusyError, finishRun, startRun } from '../_shared/runs.ts'
import { admin, isAgentOwner, requireUser } from '../_shared/supabase.ts'

const SYSTEM = `You plan Instagram content for a small brand or creator. You are revising one post idea.
Follow the brand's latest feedback closely, keep what they liked, and don't repeat versions they turned down.`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  try {
    const user = await requireUser(req)
    if (!user) return reply(401, { error: 'unauthorized' })
    if (!isAgentOwner(user)) return reply(403, { error: 'forbidden' })
    const body = await req.json().catch(() => null)
    const feedback = typeof body?.feedback === 'string' ? body.feedback.trim() : ''
    if (!isUuid(body?.post_id) || !feedback || feedback.length > 2000) return reply(400, { error: 'bad_request' })

    const { data: post, error } = await admin
      .from('posts')
      .select('id, title, post_date, status, concept, campaign_id')
      .eq('id', body.post_id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (error) throw error
    if (!post?.campaign_id) return reply(404, { error: 'not_found' })
    if (post.status !== 'concept') return reply(409, { error: 'wrong_status' })

    const kit = await loadBrandKit(user.id).catch((e) => e)
    if (kit instanceof AgentError) return reply(400, { error: 'no_brand_kit', message: kit.message })
    if (kit instanceof Error) throw kit

    let runId: string
    try {
      runId = await startRun(user.id, 'revise', post.campaign_id, post.id)
    } catch (e) {
      if (e instanceof BusyError) return reply(409, { error: 'busy', message: e.message })
      throw e
    }

    // Saved before the work starts, so the feedback is kept even if the revision fails
    const current = { title: post.title, ...post.concept }
    const saved = await admin
      .from('post_feedback')
      .insert({ post_id: post.id, user_id: user.id, stage: 'concept', author: 'user', message: feedback, snapshot: current })
    if (saved.error) {
      await finishRun(runId, { input: 0, output: 0 }, 'Couldn’t save your feedback.')
      throw saved.error
    }

    inBackground(
      (async () => {
        const usage: Usage = { input: 0, output: 0 }
        try {
          const [{ data: campaign }, { data: history }, { data: siblings }] = await Promise.all([
            admin.from('campaigns').select('brief, trend_report').eq('id', post.campaign_id).eq('user_id', user.id).single(),
            admin
              .from('post_feedback')
              .select('message, snapshot, created_at')
              .eq('post_id', post.id)
              .eq('user_id', user.id)
              .eq('stage', 'concept')
              .eq('author', 'user')
              .order('created_at'),
            admin
              .from('posts')
              .select('title, post_date')
              .eq('campaign_id', post.campaign_id)
              .eq('user_id', user.id)
              .neq('id', post.id)
              .in('status', ['concept', 'concept_approved']),
          ])

          const versions = (history ?? [])
            .map((h, i) => `Version ${i + 1}: ${JSON.stringify(h.snapshot)}\nFeedback on it: ${h.message}`)
            .join('\n\n')

          const raw = await callStructured<Partial<Concept>>(
            {
              system: SYSTEM,
              effort: 'medium',
              schema: CONCEPT_SCHEMA,
              maxTokens: 16000,
              prompt: `${brandBrief(kit)}

${trendSection(campaign?.trend_report ?? null)}

${campaign?.brief ? `The brand's notes for this plan:\n<brief>\n${campaign.brief}\n</brief>\n` : ''}
Today is ${today(kit.time_zone)}. This post is for ${post.post_date}.

Earlier versions of this idea and the brand's feedback, oldest first (the last feedback matters most):
${versions}

Other ideas already in this plan (don't duplicate them):
${(siblings ?? []).map((s) => `- ${s.post_date}: ${s.title}`).join('\n') || '(none)'}

Ideas the brand rejected before:
${await rejectedIdeas(user.id)}

Write the new version of this idea.

${CONCEPT_RULES}`,
            },
            usage,
          )
          const concept = cleanConcept(raw)
          if (!concept) throw new AgentError('The agent returned an unusable idea. Try again.')
          const { title, ...rest } = concept
          // Only replace it if it is still waiting for a decision
          const updated = await admin
            .from('posts')
            .update({ title, concept: rest, template_id: rest.template })
            .eq('id', post.id)
            .eq('user_id', user.id)
            .eq('status', 'concept')
          if (updated.error) throw updated.error
          await finishRun(runId, usage)
        } catch (e) {
          console.error('revise failed', e)
          await finishRun(runId, usage, failureMessage(e))
        }
      })(),
    )
    return reply(202, { ok: true })
  } catch (e) {
    console.error('agent-revise failed', e instanceof Error ? e.message : e)
    return reply(500, { error: 'server_error' })
  }
})
