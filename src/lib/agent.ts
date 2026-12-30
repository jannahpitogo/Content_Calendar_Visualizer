import { FunctionsHttpError } from '@supabase/supabase-js'
import { blocking, cleanFields, fullCaption, MAX_CAPTION, type TemplateFields } from '../templates/fields.mjs'
import { makeThumbnail } from './thumbnail'
import { stripMetadata } from './metadata'
import { extensionFor, MAX_FILE_BYTES, removeFiles, store, wasRefused } from './posts'
import { supabase } from './supabase'
import type { BrandKit, Campaign, Post } from './types'

export interface AgentRun {
  id: string
  kind: 'research' | 'plan' | 'create' | 'revise' | 'publish'
  campaign_id: string | null
  post_id: string | null
  status: 'running' | 'done' | 'error'
  error: string | null
  input_tokens: number
  output_tokens: number
  created_at: string
}

/**
 * Who does the agent's work. "claude-code" (default): you run /plan-posts in Claude Code, which uses your
 * Claude subscription. "api": the Edge Functions call the Claude API automatically, which needs API credit.
 */
export const AGENT_MODE: 'claude-code' | 'api' = import.meta.env.VITE_AGENT_MODE === 'api' ? 'api' : 'claude-code'

/**
 * Who may see the Agent and Brand tabs. Set VITE_AGENT_OWNER_ID to a Supabase user id to limit them to
 * one account; leave it empty to show them to everyone. It's an id because VITE_ values are public in the
 * built site, so an email here would be too. This only hides the tabs, the Edge Functions enforce it.
 */
const AGENT_OWNER_ID = (import.meta.env.VITE_AGENT_OWNER_ID as string | undefined)?.trim().toLowerCase()

export function canUseAgent(userId: string): boolean {
  return !AGENT_OWNER_ID || userId === AGENT_OWNER_ID
}

/** The command to run in Claude Code, in Claude Code mode */
export const AGENT_COMMAND = '/plan-posts'

/** Statuses that belong to the Agent tab, not the calendar */
export const AGENT_ONLY: Post['status'][] = ['concept', 'concept_approved', 'rejected']

/** Calls an agent function and turns its error reply into a readable message. */
async function invoke(name: string, body: Record<string, unknown>) {
  const { error } = await supabase.functions.invoke(name, { body })
  if (!error) return
  if (error instanceof FunctionsHttpError) {
    const reply = await error.context.json().catch(() => null)
    if (reply?.message) throw new Error(reply.message)
    if (reply?.error === 'busy') throw new Error('The agent is already working on this.')
    if (reply?.error === 'wrong_status') throw new Error('This changed in another tab. Reload and try again.')
    if (reply?.error === 'server_error') {
      throw new Error(`The ${name} function hit an error. Check its logs in Supabase → Edge Functions.`)
    }
    throw new Error(`The ${name} function answered with an error (${error.context.status}).`)
  }
  throw new Error('Couldn’t reach the agent. Check your connection and that the functions are deployed, then try again.')
}

export async function listCampaigns(): Promise<Campaign[]> {
  const { data, error } = await supabase.from('campaigns').select('*').order('created_at', { ascending: false }).limit(50)
  if (error) throw error
  return data as Campaign[]
}

/** Most images one plan can have */
export const MAX_PLAN_IMAGES = 8

/** Plan images are pictures the agent can look at and use as backgrounds. */
export function validatePlanImage(file: File): string | null {
  if (!file.type.startsWith('image/') || !extensionFor(file.type)) return 'Use JPEG, PNG, GIF, WebP or AVIF images.'
  if (file.size > MAX_FILE_BYTES) return `${file.name} is larger than 50 MB.`
  return null
}

async function uploadPlanImages(files: File[]) {
  const { data: auth } = await supabase.auth.getSession()
  if (!auth.session) throw new Error('You are signed out. Sign in again to upload.')
  const image_paths: string[] = []
  const image_urls: string[] = []
  try {
    for (const file of files) {
      const problem = validatePlanImage(file)
      if (problem) throw new Error(problem)
      const path = `${auth.session.user.id}/${crypto.randomUUID()}.${extensionFor(file.type)}`
      image_urls.push(await store(path, await stripMetadata(file), file.type))
      image_paths.push(path)
    }
  } catch (e) {
    await removeFiles(...image_paths)
    throw e
  }
  return { image_urls, image_paths }
}

/** Creates a plan for the given dates and starts the research. */
export async function startCampaign(dates: string[], brief: string, postTime: string | null, images: File[] = [], instructions = '', hook = '', takeaway = ''): Promise<Campaign> {
  const uploaded = images.length ? await uploadPlanImages(images) : null
  const { data, error, status } = await supabase
    .from('campaigns')
    .insert({ dates: [...dates].sort(), brief: brief.trim(), instructions: instructions.trim(), hook: hook.trim(), takeaway: takeaway.trim(), post_time: postTime, ...(uploaded ?? {}) })
    .select()
    .single()
  if (error) {
    // Only when the database refused it: otherwise the row may exist and point at the files
    if (uploaded && status >= 400 && status < 500) await removeFiles(...uploaded.image_paths)
    throw error
  }
  // In Claude Code mode the plan waits until you run /plan-posts
  if (AGENT_MODE === 'claude-code') return data as Campaign
  try {
    await invoke('agent-research', { campaign_id: data.id })
  } catch (e) {
    // Nothing ran, so don't leave an empty plan behind
    await supabase.from('campaigns').delete().eq('id', data.id)
    await removeFiles(...(uploaded?.image_paths ?? []))
    throw e
  }
  return data as Campaign
}

/** The Edge Functions treat a run that is still going after this long as stopped (see _shared/runs.ts) */
const STALE_MS = 10 * 60_000

export const isStale = (since: string, now: number) => now - new Date(since).getTime() > STALE_MS

/** API mode: the plan says it's being worked on, but the step was cut off before it could report an error */
export const isStuck = (c: Campaign, now: number) =>
  AGENT_MODE === 'api' && (c.status === 'researching' || c.status === 'planning') && isStale(c.updated_at, now)

/** Runs the failed step again: research if there's no report yet, otherwise planning. */
export function retryCampaign(campaign: Campaign) {
  return invoke(campaign.trend_report ? 'agent-plan' : 'agent-research', { campaign_id: campaign.id })
}

/** How many of a plan's drafts have no images yet. They can only be finished from the plan. */
export async function countUnfinishedDrafts(id: string): Promise<number> {
  const { count, error } = await supabase
    .from('posts')
    .select('id', { count: 'exact', head: true })
    .eq('campaign_id', id)
    .eq('status', 'draft')
    .is('media_path', null)
  if (error) throw error
  return count ?? 0
}

/**
 * Deletes a plan, its ideas and its drafts that have no images yet: without the plan they could never be
 * approved, and their backgrounds are deleted with it. Posts that have images stay on the calendar.
 */
export async function deleteCampaign(id: string) {
  const own = await supabase.from('campaigns').select('image_paths').eq('id', id).maybeSingle()
  if (own.error) throw own.error
  const ideas = await supabase.from('posts').delete().eq('campaign_id', id).in('status', AGENT_ONLY)
  if (ideas.error) throw ideas.error
  const drafts = await supabase.from('posts').delete().eq('campaign_id', id).eq('status', 'draft').is('media_path', null)
  if (drafts.error) throw drafts.error
  const { error } = await supabase.from('campaigns').delete().eq('id', id)
  if (error) throw error
  // Approved designs that used these images keep their own rendered copies
  await removeFiles(...(own.data?.image_paths ?? []))
}

/** Asks for a new version of an idea. In Claude Code mode the feedback waits for the next /plan-posts. */
export async function reviseConcept(post: Post, feedback: string) {
  if (AGENT_MODE === 'api') return invoke('agent-revise', { post_id: post.id, feedback })
  const { error } = await supabase.from('post_feedback').insert({
    post_id: post.id,
    stage: 'concept',
    message: feedback,
    snapshot: { title: post.title, ...post.concept },
  })
  if (error) throw error
}

export interface Feedback {
  post_id: string
  stage: 'concept' | 'design'
  author: 'user' | 'agent'
  message: string
  created_at: string
}

/** Approve, reject, or undo either, for an idea. Only ideas can be changed this way. */
export async function setConceptStatus(postId: string, status: 'concept' | 'concept_approved' | 'rejected') {
  const { data, error } = await supabase
    .from('posts')
    .update({ status })
    .eq('id', postId)
    .in('status', AGENT_ONLY)
    .select('id')
  if (error) throw error
  if (!data.length) throw new Error('This idea changed in another tab. Reload to see it.')
}

/** True when the newest feedback on a post at this stage is the user's, so a rewrite is still owed */
export function awaitingRewrite(feedback: Feedback[], postId: string, stage: Feedback['stage'] = 'concept') {
  const mine = feedback.filter((f) => f.post_id === postId && f.stage === stage)
  return mine.at(-1)?.author === 'user'
}

/* ---------- Step 2 of the review: designs and captions ---------- */

export interface DraftEdits {
  caption: string
  hashtags: string[]
  alt_text: string
  template_fields: TemplateFields
}

/** Saves your edits to a draft. Only drafts can be edited; approve renders the final images. */
export async function saveDraft(post: Post, edits: DraftEdits) {
  const { fields, problems } = cleanFields(post.template_id ?? '', edits.template_fields)
  const stop = blocking(problems)
  if (!fields || stop.length) throw new Error(`Fix these first: ${stop.join('; ')}`)
  const description = fullCaption(edits.caption, edits.hashtags)
  if (description.length > MAX_CAPTION) {
    throw new Error(`The caption and hashtags are ${description.length} characters; Instagram allows ${MAX_CAPTION}.`)
  }
  const { data, error } = await supabase
    .from('posts')
    .update({
      caption: edits.caption.trim(),
      hashtags: edits.hashtags,
      alt_text: edits.alt_text.trim() || null,
      template_fields: fields,
      description: description || null,
    })
    .eq('id', post.id)
    .eq('status', 'draft')
    .select()
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This post changed in another tab. Reload to see it.')
  return data as Post
}

/**
 * Approves a draft: draws the final images, uploads them, and marks the post ready to post.
 * Old images are removed only after the post points at the new ones.
 */
export async function approveDesign(post: Post, kit: BrandKit) {
  const fields = post.template_fields as TemplateFields | null
  if (!post.template_id || !fields) throw new Error('This post has no design yet.')
  const { data: auth } = await supabase.auth.getSession()
  const userId = auth.session?.user.id
  if (!userId) throw new Error('You are signed out. Sign in again.')

  // Loaded on demand: the renderer and fonts aren't needed until you approve
  const { renderDesign } = await import('./render')
  const images = await renderDesign(post.template_id, fields, kit)
  const base = `${userId}/posts/${crypto.randomUUID()}`
  const paths: string[] = []
  const urls: string[] = []
  let thumbPath: string | null = null
  let thumbUrl: string | null = null
  let mayBeSaved = false // true once the post might point at the new files, so they must be kept
  try {
    for (const [i, image] of images.entries()) {
      const path = `${base}-${i + 1}.jpg`
      urls.push(await store(path, image, 'image/jpeg'))
      paths.push(path)
    }
    const thumb = await makeThumbnail(new File([images[0]], 'cover.jpg', { type: 'image/jpeg' }))
    if (thumb) {
      thumbUrl = await store(`${base}_thumb.jpg`, thumb, 'image/jpeg')
      thumbPath = `${base}_thumb.jpg`
    }
    const { data, error, status } = await supabase
      .from('posts')
      .update({
        status: 'ready',
        media_url: urls[0],
        media_path: paths[0],
        media_type: 'image',
        thumb_url: thumbUrl,
        thumb_path: thumbPath,
        slide_urls: urls,
        slide_paths: paths,
      })
      .eq('id', post.id)
      .eq('status', 'draft')
      .select()
      .maybeSingle()
    mayBeSaved = error ? !wasRefused(status) : Boolean(data)
    if (error) throw error
    if (!data) throw new Error('This post changed in another tab. Reload to see it.')
    const old = new Set([post.media_path, post.thumb_path, ...(post.slide_paths ?? [])])
    for (const p of [...paths, thumbPath]) old.delete(p)
    await removeFiles(...old)
    return data as Post
  } catch (e) {
    if (!mayBeSaved) await removeFiles(...paths, thumbPath)
    throw e
  }
}

/** Takes an approved post back to draft so it can be edited again. Its images stay until it's re-approved. */
export async function reopenDraft(post: Post) {
  const { data, error } = await supabase.from('posts').update({ status: 'draft' }).eq('id', post.id).eq('status', 'ready').select('id')
  if (error) throw error
  if (!data.length) throw new Error('This post changed in another tab. Reload to see it.')
}

/** Asks the agent to redo a draft's text. In Claude Code mode it waits for the next /plan-posts. */
export async function designFeedback(post: Post, message: string) {
  if (AGENT_MODE === 'api') throw new Error('Design feedback needs Claude Code mode for now: run /plan-posts after sending it.')
  const { error } = await supabase.from('post_feedback').insert({
    post_id: post.id,
    stage: 'design',
    message,
    snapshot: { caption: post.caption, hashtags: post.hashtags, alt_text: post.alt_text, template_fields: post.template_fields },
  })
  if (error) throw error
}
