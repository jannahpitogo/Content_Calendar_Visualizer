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
//   save-draft    <post> <file>      {"caption","hashtags":[...],"alt_text","template_fields":{...}}
//   images        <campaign>         downloads the plan's uploaded images to .agent-work/ and lists them
//   fail          <campaign> <message>

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { Temporal } from 'temporal-polyfill'
import { blocking, cleanFields, cleanHashtags, fullCaption, MAX_CAPTION, SPEC } from '../src/templates/fields.mjs'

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

// Template ids and descriptions come from src/templates/spec.json, which the app uses too
const TEMPLATES = Object.fromEntries(Object.entries(SPEC).map(([id, s]) => [id, s.description]))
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

/** The plan's posting time on a post's date, in the brand's time zone, or null if the plan has none. */
async function plannedTime(uid, post) {
  if (!post.campaign_id) return null
  const campaign = await check(db.from('campaigns').select('post_time').eq('id', post.campaign_id).eq('user_id', uid).maybeSingle())
  if (!campaign?.post_time) return null
  const kit = await check(db.from('brand_kits').select('time_zone').eq('user_id', uid).maybeSingle())
  const local = Temporal.PlainDateTime.from(`${post.post_date}T${campaign.post_time}`)
  try {
    return local.toZonedDateTime(kit?.time_zone ?? 'UTC').toInstant().toString()
  } catch {
    return local.toZonedDateTime('UTC').toInstant().toString()
  }
}

async function ownCampaign(uid, id) {
  if (!UUID.test(id ?? '')) fail('Give a campaign id.')
  const campaign = await check(db.from('campaigns').select('*').eq('id', id).eq('user_id', uid).maybeSingle())
  if (!campaign) fail('No such campaign for this user.')
  return campaign
}

/**
 * For each campaign, the dates that still need an idea: every date except those whose idea was approved
 * (or is already a draft or post). Undecided and rejected ideas get replaced.
 */
async function datesToPlan(uid, campaigns) {
  const ids = campaigns.map((c) => c.id)
  const kept = ids.length
    ? await check(
        db.from('posts').select('campaign_id, post_date').eq('user_id', uid).in('campaign_id', ids).not('status', 'in', '(concept,rejected)'),
      )
    : []
  return new Map(
    campaigns.map((c) => {
      const taken = new Set(kept.filter((k) => k.campaign_id === c.id).map((k) => k.post_date))
      return [c.id, [...c.dates].sort().filter((d) => !taken.has(d))]
    }),
  )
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
      .select('id, dates, brief, hook, takeaway, instructions, post_time, image_urls, status, trend_report, error, created_at')
      .eq('user_id', uid)
      .in('status', ['researching', 'planning', 'error'])
      .order('created_at'),
  )
  const toPlan = await datesToPlan(uid, campaigns)
  const rejected = await check(
    db.from('posts').select('title, concept').eq('user_id', uid).eq('status', 'rejected').order('created_at', { ascending: false }).limit(20),
  )

  // Each campaign's brief and trend report, read once
  const briefs = new Map()
  const campaignInfo = async (id) => {
    if (!briefs.has(id)) {
      const c = await check(db.from('campaigns').select('brief, hook, takeaway, instructions, trend_report, image_urls').eq('id', id).eq('user_id', uid).single())
      briefs.set(id, { campaign_id: id, campaign_brief: c.brief, campaign_hook: c.hook, campaign_takeaway: c.takeaway, campaign_instructions: c.instructions, trend_report: c.trend_report?.summary ?? null, uploaded_images: c.image_urls })
    }
    return briefs.get(id)
  }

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
    const waiting = ideas.filter((idea) => feedback.filter((f) => f.post_id === idea.id).at(-1)?.author === 'user')
    // The other ideas in the same plans, in one query
    const siblings = waiting.length
      ? await check(
          db
            .from('posts')
            .select('id, title, post_date, campaign_id')
            .eq('user_id', uid)
            .in('campaign_id', [...new Set(waiting.map((i) => i.campaign_id))])
            .in('status', ['concept', 'concept_approved']),
        )
      : []
    for (const idea of waiting) {
      const history = feedback.filter((f) => f.post_id === idea.id && f.author === 'user')
      revisions.push({
        post_id: idea.id,
        post_date: idea.post_date,
        current: { title: idea.title, ...idea.concept },
        feedback_history: history.map((h) => ({ version: h.snapshot, feedback: h.message })),
        other_ideas_in_plan: siblings
          .filter((p) => p.campaign_id === idea.campaign_id && p.id !== idea.id)
          .map((p) => ({ title: p.title, post_date: p.post_date })),
        ...(await campaignInfo(idea.campaign_id)),
      })
    }
  }

  // Approved ideas waiting for a caption and design text
  const approved = await check(
    db
      .from('posts')
      .select('id, title, post_date, concept, template_id, campaign_id')
      .eq('user_id', uid)
      .eq('status', 'concept_approved')
      .order('post_date'),
  )
  const creates = []
  for (const post of approved) {
    creates.push({ post_id: post.id, post_date: post.post_date, idea: { title: post.title, ...post.concept }, template: post.template_id, ...(await campaignInfo(post.campaign_id)) })
  }

  // Drafts whose latest design feedback is from the user
  const drafts = await check(
    db
      .from('posts')
      .select('id, title, post_date, concept, template_id, caption, hashtags, alt_text, template_fields, campaign_id')
      .eq('user_id', uid)
      .eq('status', 'draft')
      .not('campaign_id', 'is', null),
  )
  const designRevisions = []
  if (drafts.length) {
    const feedback = await check(
      db
        .from('post_feedback')
        .select('post_id, author, message, snapshot, created_at')
        .eq('user_id', uid)
        .eq('stage', 'design')
        .in('post_id', drafts.map((d) => d.id))
        .order('created_at'),
    )
    for (const d of drafts) {
      const history = feedback.filter((f) => f.post_id === d.id)
      if (history.at(-1)?.author !== 'user') continue
      designRevisions.push({
        post_id: d.id,
        post_date: d.post_date,
        idea: { title: d.title, ...d.concept },
        template: d.template_id,
        current: { caption: d.caption, hashtags: d.hashtags, alt_text: d.alt_text, template_fields: d.template_fields },
        feedback_history: history.filter((h) => h.author === 'user').map((h) => ({ version: h.snapshot, feedback: h.message })),
        ...(await campaignInfo(d.campaign_id)),
      })
    }
  }

  out({
    today: today(kit?.time_zone ?? 'UTC'),
    brand_kit: kit,
    brand_kit_ready: Boolean(kit?.niche?.trim()),
    templates: TEMPLATES,
    template_fields: Object.fromEntries(Object.entries(SPEC).map(([id, s]) => [id, s.fields])),
    rejected_ideas: rejected.map((p) => ({ title: p.title, hook: p.concept?.hook ?? null })),
    campaigns: campaigns.map((c) => ({ ...c, dates_to_plan: toPlan.get(c.id) })),
    revisions,
    creates,
    design_revisions: designRevisions,
  })
}

async function saveReport(uid, id, file) {
  const campaign = await ownCampaign(uid, id)
  if (!['researching', 'error'].includes(campaign.status)) fail(`This plan is "${campaign.status}", so its report was left as is.`)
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
  if (!['planning', 'error'].includes(campaign.status)) fail(`This plan is "${campaign.status}", so it was left as is.`)
  if (!campaign.trend_report) fail('Save the research report first (save-report).')
  const dates = (await datesToPlan(uid, [campaign])).get(campaign.id)
  const input = readJson(file)
  const byDate = new Map()
  const problems = []
  for (const raw of Array.isArray(input.concepts) ? input.concepts : []) {
    const concept = cleanConcept(raw)
    if (!concept) problems.push(`Unusable idea for ${raw?.date ?? '?'} (needs title, hook and a valid template)`)
    else if (!campaign.dates.includes(raw.date)) problems.push(`${raw.date} isn't one of the plan's dates`)
    else if (!dates.includes(raw.date)) problems.push(`${raw.date} already has an approved idea, so it was skipped`)
    else if (!byDate.has(raw.date)) byDate.set(raw.date, concept)
  }
  const missing = dates.filter((d) => !byDate.has(d))
  if (missing.length) fail(`Missing ideas for ${missing.join(', ')}. ${problems.join('; ')}`.trim())

  // Undecided and rejected ideas for these dates are replaced. The new ones go in first, so a failed
  // save never leaves the plan empty.
  const old = !dates.length ? [] : await check(
    db.from('posts').select('id').eq('campaign_id', campaign.id).eq('user_id', uid).in('status', ['concept', 'rejected']).in('post_date', dates),
  )
  if (dates.length) {
    await check(
      db.from('posts').insert(
        dates.map((date) => {
          const { title, ...concept } = byDate.get(date)
          return { user_id: uid, campaign_id: campaign.id, title, post_date: date, status: 'concept', concept, template_id: concept.template }
        }),
      ),
    )
  }
  if (old.length) await check(db.from('posts').delete().eq('user_id', uid).in('id', old.map((p) => p.id)))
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

async function saveDraft(uid, postId, file) {
  if (!UUID.test(postId ?? '')) fail('Give a post id.')
  const post = await check(
    db.from('posts').select('id, status, post_date, template_id, campaign_id').eq('id', postId).eq('user_id', uid).maybeSingle(),
  )
  if (!post) fail('No such post for this user.')
  if (!['concept_approved', 'draft'].includes(post.status)) fail(`This post is "${post.status}", so it was left as is.`)
  const input = readJson(file)
  const { fields, problems } = cleanFields(post.template_id, input.template_fields)
  // Backgrounds must be images uploaded to this post's plan
  const notes = []
  if (fields?._backgrounds) {
    const own = post.campaign_id
      ? (await check(db.from('campaigns').select('image_urls').eq('id', post.campaign_id).eq('user_id', uid).maybeSingle()))?.image_urls ?? []
      : []
    const allowed = fields._backgrounds.filter((u) => own.includes(u))
    if (allowed.length < fields._backgrounds.length) notes.push('Some _backgrounds weren’t among the plan’s uploaded images, so they were dropped')
    if (allowed.length) fields._backgrounds = allowed
    else delete fields._backgrounds
  }
  const stop = blocking(problems)
  if (!fields || stop.length) fail(`Fix the template fields: ${stop.join('; ')}`)
  const caption = clip(input.caption, MAX_CAPTION)
  if (!caption) fail('The caption is missing.')
  const hashtags = cleanHashtags(Array.isArray(input.hashtags) ? input.hashtags : [])
  const altText = clip(input.alt_text, 1000) || null
  const description = fullCaption(caption, hashtags)
  if (description.length > MAX_CAPTION) {
    fail(`The caption and hashtags are ${description.length} characters; Instagram allows ${MAX_CAPTION}. Shorten them.`)
  }

  if (post.status === 'draft') {
    await check(
      db.from('post_feedback').insert({
        post_id: post.id,
        user_id: uid,
        stage: 'design',
        author: 'agent',
        message: 'Revised',
        snapshot: { caption, hashtags, alt_text: altText, template_fields: fields },
      }),
    )
  }
  // Set once, when the idea becomes a draft, so a time you change or clear later is kept
  const time = post.status === 'concept_approved' ? { scheduled_at: await plannedTime(uid, post) } : {}
  await check(
    db
      .from('posts')
      .update({ status: 'draft', caption, hashtags, alt_text: altText, template_fields: fields, description, ...time })
      .eq('id', post.id)
      .eq('user_id', uid)
      .eq('status', post.status),
  )
  // Once no approved idea is left without a draft, the plan moves to reviewing posts
  const left = await check(
    db.from('posts').select('id').eq('campaign_id', post.campaign_id).eq('user_id', uid).eq('status', 'concept_approved'),
  )
  if (!left.length) {
    await check(db.from('campaigns').update({ status: 'review', updated_at: now() }).eq('id', post.campaign_id).eq('user_id', uid).in('status', ['concepts_ready', 'creating']))
  }
  out({ ok: true, post: post.id, status: 'draft', notes: [...problems, ...notes] })
}

async function downloadImages(uid, id) {
  const campaign = await ownCampaign(uid, id)
  if (!campaign.image_urls?.length) fail('This plan has no uploaded images.')
  mkdirSync(`.agent-work/images-${campaign.id}`, { recursive: true })
  const images = []
  for (const [i, imageUrl] of campaign.image_urls.entries()) {
    const res = await fetch(imageUrl)
    if (!res.ok) fail(`Couldn't download image ${i + 1} (${res.status}).`)
    const ext = (campaign.image_paths?.[i] ?? imageUrl).split('.').pop().replace(/[^a-z0-9]/gi, '') || 'jpg'
    const file = `.agent-work/images-${campaign.id}/${i + 1}.${ext}`
    writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    images.push({ file, url: imageUrl })
  }
  out({ ok: true, images })
}

async function markFailed(uid, id, message) {
  const campaign = await ownCampaign(uid, id)
  const text = clip(message, 500) || 'The agent couldn’t finish this plan.'
  await check(db.from('campaigns').update({ status: 'error', error: text, updated_at: now() }).eq('id', campaign.id).eq('user_id', uid))
  out({ ok: true, campaign: campaign.id, status: 'error' })
}

const COMMANDS = ['pending', 'save-report', 'save-plan', 'save-revision', 'save-draft', 'images', 'fail']
const [command, a, b] = process.argv.slice(2)
if (!COMMANDS.includes(command)) {
  fail('Commands: pending | save-report <campaign> <file> | save-plan <campaign> <file> | save-revision <post> <file> | save-draft <post> <file> | images <campaign> | fail <campaign> <message>')
}
const uid = await userId()
switch (command) {
  case 'pending':
    await pending(uid)
    break
  case 'images':
    await downloadImages(uid, a)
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
  case 'save-draft':
    await saveDraft(uid, a, b)
    break
  case 'fail':
    await markFailed(uid, a, b)
    break
}
