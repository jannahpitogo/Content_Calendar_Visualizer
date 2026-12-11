import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../lib/errors'
import { listPosts } from '../lib/posts'
import { supabase } from '../lib/supabase'
import type { Post } from '../lib/types'

// Same order as listPosts
const newestFirst = (a: Post, b: Post) =>
  b.post_date.localeCompare(a.post_date) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)

/**
 * Loads the signed-in user's posts and reloads them when they change elsewhere (the agent, another tab).
 * The caller must remount (key by user id) when the user changes.
 */
export function usePosts(userId: string) {
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)
  const loaded = useRef(false) // true once the full list has arrived

  const refresh = useCallback(async () => {
    const request = ++latest.current
    try {
      const next = await listPosts()
      if (request !== latest.current) return // a newer request replaced this one
      loaded.current = true
      setPosts(next)
      setError(null)
    } catch (e) {
      if (request !== latest.current) return
      loaded.current = false
      setError(errorMessage(e))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    refresh()
    // Changes arrive in bursts (a plan inserts several posts), so wait for a quiet moment
    let timer: ReturnType<typeof setTimeout> | undefined
    let connected = false
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(refresh, 1000)
    }
    const channel = supabase
      .channel(`posts:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts', filter: `user_id=eq.${userId}` }, soon)
      .subscribe((status, err) => {
        // After a dropped connection, catch up on anything missed (the first connect follows the load above)
        if (status === 'SUBSCRIBED' && connected) soon()
        if (status === 'SUBSCRIBED') connected = true
        if (err) console.warn('Live post updates stopped', err)
      })
    return () => {
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [refresh, userId])

  /** Applies a change this tab just made, without downloading everything again. */
  const apply = useCallback(
    (id: string, saved: Post | null) => {
      // Without a complete list (still loading, or the load failed), fetch it instead
      if (!loaded.current) return void refresh()
      setPosts((current) => {
        const others = current.filter((p) => p.id !== id)
        return saved ? [...others, saved].sort(newestFirst) : others
      })
    },
    [refresh],
  )

  return { posts, loading, error, apply }
}
