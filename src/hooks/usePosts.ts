import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../lib/errors'
import { listPosts } from '../lib/posts'
import type { Post } from '../lib/types'

// Same order as listPosts
const newestFirst = (a: Post, b: Post) =>
  b.post_date.localeCompare(a.post_date) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)

/** Loads the signed-in user's posts. The caller must remount (key by user id) when the user changes. */
export function usePosts() {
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
  }, [refresh])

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
