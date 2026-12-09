import { useCallback, useEffect, useState } from 'react'
import { listPosts } from '../lib/posts'
import type { Post } from '../lib/types'

/** Loads the signed-in user's posts. Pass null when signed out. */
export function usePosts(userId: string | null) {
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(Boolean(userId))
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!userId) {
      setPosts([])
      setLoading(false)
      return
    }
    try {
      setPosts(await listPosts())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    setLoading(Boolean(userId))
    refresh()
  }, [refresh, userId])

  return { posts, loading, error, refresh }
}
