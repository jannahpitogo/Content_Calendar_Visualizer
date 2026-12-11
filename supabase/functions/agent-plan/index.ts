// Step 2 of a plan: turns the trend report into one post idea per date, for you to approve.
// Deploy: supabase functions deploy agent-plan
import { brandBrief, loadBrandKit, today } from '../_shared/brand.ts'
import { AgentError, callStructured, failureMessage, type Usage } from '../_shared/claude.ts'
import { cleanConcept, CONCEPT_RULES, type Concept, PLAN_SCHEMA, rejectedIdeas, trendSection } from '../_shared/concepts.ts'
import { cors, inBackground, isUuid, reply } from '../_shared/http.ts'
import { BusyError, finishRun, startRun } from '../_shared/runs.ts'
import { admin, requireUser } from '../_shared/supabase.ts'

const SYSTEM = `You plan Instagram content for a small brand or creator. You turn trend research into specific post ideas
that this audience will stop for, save and share. Every idea must be different from the others in the plan.`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  try {
    const user = await requireUser(req)
    if (!user) return reply(401, { error: 'unauthorized' })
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
          const dates: string[] = [...campaign.dates].sort()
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

          // A retry replaces ideas that are still waiting for a decision; approved and rejected ones stay
          const cleared = await admin.from('posts').delete().eq('campaign_id', campaign.id).eq('user_id', user.id).eq('status', 'concept')
          if (cleared.error) throw cleared.error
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
