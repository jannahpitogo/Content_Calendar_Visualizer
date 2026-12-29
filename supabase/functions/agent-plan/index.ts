// Step 2 of a plan: turns the trend report into one post idea per date, for you to approve.
// Deploy: supabase functions deploy agent-plan
import { brandBrief, loadBrandKit, today } from '../_shared/brand.ts'
import { AgentError, callStructured, failureMessage, type Usage } from '../_shared/claude.ts'
import { cleanConcept, CONCEPT_RULES, type Concept, PLAN_SCHEMA, rejectedIdeas, trendSection } from '../_shared/concepts.ts'
import { cors, inBackground, isUuid, reply } from '../_shared/http.ts'
import { BusyError, finishRun, startRun } from '../_shared/runs.ts'
import { admin, isAgentOwner, requireUser } from '../_shared/supabase.ts'

const SYSTEM = `You plan Instagram content for a small brand or creator. You turn trend research into specific post ideas
that this audience will stop for, save and share. Every idea must be different from the others in the plan.`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  try {
    const user = await requireUser(req)
    if (!user) return reply(401, { error: 'unauthorized' })
    if (!isAgentOwner(user)) return reply(403, { error: 'forbidden' })
    const body = await req.json().catch(() => null)
    if (!isUuid(body?.campaign_id)) return reply(400, { error: 'bad_request' })

    const { data: campaign, error } = await admin
      .from('campaigns')
      .select('id, dates, brief, status, trend_report')
      .eq('id', body.campaign_id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (error) throw error
    if (!campaign) return reply(404, { error: 'not_found' })
    if (!campaign.trend_report || !['planning', 'error'].includes(campaign.status)) {
      return reply(409, { error: 'wrong_status' })
    }

    const kit = await loadBrandKit(user.id).catch((e) => e)
    if (kit instanceof AgentError) return reply(400, { error: 'no_brand_kit', message: kit.message })
    if (kit instanceof Error) throw kit

    let runId: string
    try {
      runId = await startRun(user.id, 'plan', campaign.id)
    } catch (e) {
      if (e instanceof BusyError) return reply(409, { error: 'busy', message: e.message })
      throw e
    }
    await admin.from('campaigns').update({ status: 'planning', error: null, updated_at: new Date().toISOString() }).eq('id', campaign.id)

    inBackground(
      (async () => {
        const usage: Usage = { input: 0, output: 0 }
        try {
          // Dates whose idea was already approved (or turned into a post) keep it
          const kept = await admin
            .from('posts')
            .select('post_date')
            .eq('campaign_id', campaign.id)
            .eq('user_id', user.id)
            .not('status', 'in', '(concept,rejected)')
          if (kept.error) throw kept.error
          const taken = new Set(kept.data.map((p) => p.post_date))
          const dates: string[] = [...campaign.dates].sort().filter((d: string) => !taken.has(d))
          if (!dates.length) throw new AgentError('Every date in this plan already has an approved idea.')
          const result = await callStructured<{ concepts: (Partial<Concept> & { date?: string })[] }>(
            {
              system: SYSTEM,
              effort: 'medium',
              schema: PLAN_SCHEMA,
              prompt: `${brandBrief(kit)}

${trendSection(campaign.trend_report)}

${campaign.brief ? `The brand's notes for this plan:\n<brief>\n${campaign.brief}\n</brief>\n` : ''}
Ideas the brand rejected before (don't suggest these or close variations):
${await rejectedIdeas(user.id)}

Today is ${today(kit.time_zone)}. Write exactly one post idea for each of these dates: ${dates.join(', ')}.
${taken.size ? `Ideas for ${[...taken].join(', ')} are already approved; don't duplicate them.` : ''}
Use moments that fall on or near a date when they fit.

${CONCEPT_RULES}`,
            },
            usage,
          )

          // One clean idea per requested date
          const byDate = new Map<string, Concept>()
          for (const raw of result.concepts ?? []) {
            const concept = cleanConcept(raw)
            if (concept && raw.date && dates.includes(raw.date) && !byDate.has(raw.date)) byDate.set(raw.date, concept)
          }
          const missing = dates.filter((d) => !byDate.has(d))
          if (missing.length) throw new AgentError(`The agent didn't plan ${missing.join(', ')}. Try again.`)

          // A retry replaces undecided and rejected ideas for these dates. The new ones go in first,
          // so a failed save never leaves the plan empty.
          const old = await admin
            .from('posts')
            .select('id')
            .eq('campaign_id', campaign.id)
            .eq('user_id', user.id)
            .in('status', ['concept', 'rejected'])
            .in('post_date', dates)
          if (old.error) throw old.error
          const inserted = await admin.from('posts').insert(
            dates.map((date) => {
              const { title, ...concept } = byDate.get(date)!
              return {
                user_id: user.id,
                campaign_id: campaign.id,
                title,
                post_date: date,
                status: 'concept',
                concept,
                template_id: concept.template,
              }
            }),
          )
          if (inserted.error) throw inserted.error
          if (old.data.length) {
            const cleared = await admin.from('posts').delete().eq('user_id', user.id).in('id', old.data.map((p) => p.id))
            if (cleared.error) throw cleared.error
          }
          await admin
            .from('campaigns')
            .update({ status: 'concepts_ready', updated_at: new Date().toISOString() })
            .eq('id', campaign.id)
          await finishRun(runId, usage)
        } catch (e) {
          console.error('plan failed', e)
          const message = failureMessage(e)
          await finishRun(runId, usage, message)
          await admin
            .from('campaigns')
            .update({ status: 'error', error: message, updated_at: new Date().toISOString() })
            .eq('id', campaign.id)
        }
      })(),
    )
    return reply(202, { ok: true })
  } catch (e) {
    console.error('agent-plan failed', e instanceof Error ? e.message : e)
    return reply(500, { error: 'server_error' })
  }
})
