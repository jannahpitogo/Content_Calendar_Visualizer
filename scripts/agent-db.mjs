#!/usr/bin/env node
// Lets Claude Code act as the content agent (the free "Claude Code mode"), using your Claude subscription
// instead of API credit. Claude Code runs it through the /plan-posts command.
//
// Needs two files in the project root, both kept out of git:
//   .env               VITE_SUPABASE_URL (already there for the app)
//   .env.agent.local   SUPABASE_SERVICE_ROLE_KEY and AGENT_USER_EMAIL (see README)
//
// The service role key bypasses the database's access rules, so every query here is limited to
// AGENT_USER_EMAIL's data. Other accounts on the same project are never read or changed.
//
// Commands (all print JSON):
//   pending                          brand kit and all work waiting for the agent
//   save-report   <campaign> <file>  {"summary": "...", "sources": [{"url","title"}]}
//   save-plan     <campaign> <file>  {"concepts": [{"date","title","hook","angle","template","reason"}]}
//   save-revision <post> <file>      {"title","hook","angle","template","reason"}
//   fail          <campaign> <message>

import { existsSync, readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

for (const file of ['.env', '.env.agent.local']) if (existsSync(file)) process.loadEnvFile(file)

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const email = process.env.AGENT_USER_EMAIL?.trim().toLowerCase()

function fail(message, code = 1) {
  console.error(JSON.stringify({ error: message }))
  process.exit(code)
}

if (!url || !key || !email) {
  fail('Missing settings. Create .env.agent.local with SUPABASE_SERVICE_ROLE_KEY and AGENT_USER_EMAIL (see README).')
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

// Keep in sync with supabase/functions/_shared/templates.ts
const TEMPLATES = {
  quote: 'A single bold quote, statement or hot take',
  tips: 'A numbered list of 3–5 tips, steps or facts',
  announcement: 'News, a launch, an event or an offer, with a call to action',
  carousel: 'A multi-slide carousel that teaches something or tells a story (people swipe)',
  before_after: 'A comparison: before/after, myth vs fact, or do vs don’t',
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const now = () => new Date().toISOString()
const out = (value) => console.log(JSON.stringify(value, null, 2))

async function check(promise) {
  const { data, error } = await promise
  if (error) fail(error.message)
  return data
}

async function userId() {
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) fail(`Couldn't look up the user: ${error.message}`)
    const user = data.users.find((u) => u.email?.toLowerCase() === email)
    if (user) return user.id
    if (data.users.length < 1000) fail(`No account uses ${email}. Check AGENT_USER_EMAIL.`)
  }
}

function readJson(file) {
  if (!file || !existsSync(file)) fail(`File not found: ${file}`)
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    fail(`${file} isn't valid JSON: ${e.message}`)
  }
}

const clip = (s, n) => (typeof s === 'string' ? s.trim().slice(0, n) : '')

function cleanConcept(c) {
  if (!c || !Object.hasOwn(TEMPLATES, c.template)) return null
  const concept = {
    title: clip(c.title, 80),
    hook: clip(c.hook, 200),
    angle: clip(c.angle, 1000),
    template: c.template,
    reason: clip(c.reason, 500),
  }
  return concept.title && concept.hook ? concept : null
}

function today(timeZone) {
  try {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone }).format(new Date())
  } catch {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date())
  }
}

async function ownCampaign(uid, id) {
  if (!UUID.test(id ?? '')) fail('Give a campaign id.')
  const campaign = await check(db.from('campaigns').select('*').eq('id', id).eq('user_id', uid).maybeSingle())
  if (!campaign) fail('No such campaign for this user.')
  return campaign
}

async function pending(uid) {
  const kit = await check(
    db
      .from('brand_kits')
      .select('name, niche, audience, voice, dos, donts, default_hashtags, time_zone')
      .eq('user_id', uid)
      .maybeSingle(),
  )
  const campaigns = await check(
    db
      .from('campaigns')
      .select('id, dates, brief, post_time, status, trend_report, error, created_at')
      .eq('user_id', uid)
      .in('status', ['researching', 'planning', 'error'])
      .order('created_at'),
  )
  const rejected = await check(
    db.from('posts').select('title, concept').eq('user_id', uid).eq('status', 'rejected').order('created_at', { ascending: false }).limit(20),
  )

  // Ideas whose latest feedback is from the user and hasn't been answered yet
  const ideas = await check(
    db.from('posts').select('id, title, post_date, concept, campaign_id').eq('user_id', uid).eq('status', 'concept'),
  )
  const revisions = []
  if (ideas.length) {
    const feedback = await check(
      db
        .from('post_feedback')
        .select('post_id, author, message, snapshot, created_at')
        .eq('user_id', uid)
        .eq('stage', 'concept')
        .in('post_id', ideas.map((i) => i.id))
        .order('created_at'),
    )
    for (const idea of ideas) {
      const history = feedback.filter((f) => f.post_id === idea.id)
      if (history.at(-1)?.author !== 'user') continue
      const campaign = await check(db.from('campaigns').select('brief, trend_report').eq('id', idea.campaign_id).eq('user_id', uid).single())
      const siblings = await check(
        db
          .from('posts')
          .select('title, post_date')
          .eq('campaign_id', idea.campaign_id)
          .eq('user_id', uid)
          .neq('id', idea.id)
          .in('status', ['concept', 'concept_approved']),
      )
      revisions.push({
        post_id: idea.id,
        post_date: idea.post_date,
        current: { title: idea.title, ...idea.concept },
        feedback_history: history.filter((h) => h.author === 'user').map((h) => ({ version: h.snapshot, feedback: h.message })),
        other_ideas_in_plan: siblings,
        campaign_brief: campaign.brief,
        trend_report: campaign.trend_report?.summary ?? null,
      })
    }
  }

  out({
    today: today(kit?.time_zone ?? 'UTC'),
    brand_kit: kit,
    brand_kit_ready: Boolean(kit?.niche?.trim()),
    templates: TEMPLATES,
    rejected_ideas: rejected.map((p) => ({ title: p.title, hook: p.concept?.hook ?? null })),
    campaigns,
    revisions,
  })
}

async function saveReport(uid, id, file) {
  const campaign = await ownCampaign(uid, id)
  const input = readJson(file)
  const summary = clip(input.summary, 8000)
  if (!summary) fail('The report has no summary.')
  const sources = (Array.isArray(input.sources) ? input.sources : [])
    .filter((s) => typeof s?.url === 'string' && /^https?:\/\//i.test(s.url))
    .slice(0, 15)
    .map((s) => ({ url: s.url.slice(0, 1000), title: clip(s.title, 300) || s.url.slice(0, 300) }))
  await check(
    db
      .from('campaigns')
      .update({ trend_report: { summary, sources, generated_at: now() }, status: 'planning', error: null, updated_at: now() })
      .eq('id', campaign.id)
      .eq('user_id', uid),
  )
  out({ ok: true, campaign: campaign.id, status: 'planning', sources: sources.length })
}

async function savePlan(uid, id, file) {
  const campaign = await ownCampaign(uid, id)
  const dates = [...campaign.dates].sort()
  const input = readJson(file)
  const byDate = new Map()
  const problems = []
  for (const raw of Array.isArray(input.concepts) ? input.concepts : []) {
    const concept = cleanConcept(raw)
    if (!concept) problems.push(`Unusable idea for ${raw?.date ?? '?'} (needs title, hook and a valid template)`)
    else if (!dates.includes(raw.date)) problems.push(`${raw.date} isn't one of the plan's dates`)
    else if (!byDate.has(raw.date)) byDate.set(raw.date, concept)
  }
  const missing = dates.filter((d) => !byDate.has(d))
  if (missing.length) fail(`Missing ideas for ${missing.join(', ')}. ${problems.join('; ')}`.trim())

  // Ideas still waiting for a decision are replaced; approved and rejected ones stay
  await check(db.from('posts').delete().eq('campaign_id', campaign.id).eq('user_id', uid).eq('status', 'concept'))
  await check(
    db.from('posts').insert(
      dates.map((date) => {
        const { title, ...concept } = byDate.get(date)
        return { user_id: uid, campaign_id: campaign.id, title, post_date: date, status: 'concept', concept, template_id: concept.template }
      }),
    ),
  )
  await check(db.from('campaigns').update({ status: 'concepts_ready', error: null, updated_at: now() }).eq('id', campaign.id).eq('user_id', uid))
  out({ ok: true, campaign: campaign.id, status: 'concepts_ready', ideas: dates.length, warnings: problems })
}

async function saveRevision(uid, postId, file) {
  if (!UUID.test(postId ?? '')) fail('Give a post id.')
  const post = await check(db.from('posts').select('id, status').eq('id', postId).eq('user_id', uid).maybeSingle())
  if (!post) fail('No such post for this user.')
  if (post.status !== 'concept') fail('This idea was already approved or rejected, so it was left as is.')
  const concept = cleanConcept(readJson(file))
  if (!concept) fail('The revision needs a title, a hook and a valid template.')
  const { title, ...rest } = concept
  // The agent's reply goes in first: the post update that follows is what refreshes the app
  await check(
    db.from('post_feedback').insert({ post_id: post.id, user_id: uid, stage: 'concept', author: 'agent', message: 'Revised', snapshot: concept }),
  )
  await check(db.from('posts').update({ title, concept: rest, template_id: rest.template }).eq('id', post.id).eq('user_id', uid).eq('status', 'concept'))
  out({ ok: true, post: post.id })
}

async function markFailed(uid, id, message) {
  const campaign = await ownCampaign(uid, id)
  const text = clip(message, 500) || 'The agent couldn’t finish this plan.'
  await check(db.from('campaigns').update({ status: 'error', error: text, updated_at: now() }).eq('id', campaign.id).eq('user_id', uid))
  out({ ok: true, campaign: campaign.id, status: 'error' })
}

const [command, a, b] = process.argv.slice(2)
const uid = await userId()
switch (command) {
  case 'pending':
    await pending(uid)
    break
  case 'save-report':
    await saveReport(uid, a, b)
    break
  case 'save-plan':
    await savePlan(uid, a, b)
    break
  case 'save-revision':
    await saveRevision(uid, a, b)
    break
  case 'fail':
    await markFailed(uid, a, b)
    break
  default:
    fail('Commands: pending | save-report <campaign> <file> | save-plan <campaign> <file> | save-revision <post> <file> | fail <campaign> <message>')
}
