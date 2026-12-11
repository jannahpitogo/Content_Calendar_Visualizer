import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Campaign, Post } from './types'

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

/** Creates a plan for the given dates and starts the research. */
export async function startCampaign(dates: string[], brief: string, postTime: string | null): Promise<Campaign> {
  const { data, error } = await supabase
    .from('campaigns')
    .insert({ dates: [...dates].sort(), brief: brief.trim(), post_time: postTime })
    .select()
    .single()
  if (error) throw error
  // In Claude Code mode the plan waits until you run /plan-posts
  if (AGENT_MODE === 'claude-code') return data as Campaign
  try {
    await invoke('agent-research', { campaign_id: data.id })
  } catch (e) {
    // Nothing ran, so don't leave an empty plan behind
    await supabase.from('campaigns').delete().eq('id', data.id)
    throw e
  }
  return data as Campaign
}

/** Runs the failed step again: research if there's no report yet, otherwise planning. */
export function retryCampaign(campaign: Campaign) {
  return invoke(campaign.trend_report ? 'agent-plan' : 'agent-research', { campaign_id: campaign.id })
}

/** Deletes a plan and the ideas that never made it to the calendar. Posts already on the calendar stay. */
export async function deleteCampaign(id: string) {
  const ideas = await supabase.from('posts').delete().eq('campaign_id', id).in('status', AGENT_ONLY)
  if (ideas.error) throw ideas.error
  const { error } = await supabase.from('campaigns').delete().eq('id', id)
  if (error) throw error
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
    .in('status', ['concept', 'concept_approved', 'rejected'])
    .select('id')
  if (error) throw error
  if (!data.length) throw new Error('This idea changed in another tab. Reload to see it.')
}
