import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentRun, Feedback } from '../lib/agent'
import { errorMessage } from '../lib/errors'
import { supabase } from '../lib/supabase'
import type { Campaign, Post } from '../lib/types'

/** One plan, its ideas and its agent runs, kept up to date live while the agent works. */
export function useCampaign(id: string) {
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [posts, setPosts] = useState<Post[]>([])
  const [runs, setRuns] = useState<AgentRun[]>([])
  const [feedback, setFeedback] = useState<Feedback[]>([])
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)

  const refresh = useCallback(async () => {
    const request = ++latest.current
    const [c, p, r] = await Promise.all([
      supabase.from('campaigns').select('*').eq('id', id).maybeSingle(),
      supabase.from('posts').select('*').eq('campaign_id', id).order('post_date').order('created_at'),
      supabase.from('agent_runs').select('*').eq('campaign_id', id).order('created_at', { ascending: false }).limit(50),
    ])
    if (request !== latest.current) return // a newer refresh replaced this one
    const ids = (p.data ?? []).map((post) => post.id)
    const f = ids.length
      ? await supabase.from('post_feedback').select('post_id, stage, author, message, created_at').in('post_id', ids).order('created_at')
      : { data: [], error: null }
    if (request !== latest.current) return
    const failed = c.error ?? p.error ?? r.error ?? f.error
    if (failed) return setError(errorMessage(failed))
    setFeedback(f.data as Feedback[])
    setError(null)
    setCampaign(c.data as Campaign | null)
    setPosts(p.data as Post[])
    setRuns(r.data as AgentRun[])
  }, [id])

  useEffect(() => {
    refresh()
    // Any change reloads the whole plan: it's small, and this can't miss or misorder an update
    let timer: ReturnType<typeof setTimeout> | undefined
    let connected = false
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(refresh, 300)
    }
    const channel = supabase
      .channel(`campaign:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'campaigns', filter: `id=eq.${id}` }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts', filter: `campaign_id=eq.${id}` }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agent_runs', filter: `campaign_id=eq.${id}` }, soon)
      .subscribe((status) => {
        // After a dropped connection, catch up on anything missed (the first connect follows the load above)
        if (status === 'SUBSCRIBED' && connected) soon()
        if (status === 'SUBSCRIBED') connected = true
      })
    return () => {
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [id, refresh])

  return { campaign, posts, runs, feedback, error, refresh }
}
