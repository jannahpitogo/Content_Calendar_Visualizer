import { useCallback, useEffect, useState } from 'react'
import { listPosts } from '../lib/posts'
import { isConfigured } from '../lib/supabase'
import type { Post } from '../lib/types'

export function usePosts() {
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!isConfigured) {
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
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  return { posts, loading, error, refresh }
}
