import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

/** How many agent ideas are waiting for your decision, kept up to date live. */
export function usePendingIdeas(userId: string) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = async () => {
      const { count: n, error } = await supabase
        .from('posts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'concept')
      if (active && !error) setCount(n ?? 0)
    }
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(load, 500)
    }
    const channel = supabase
      .channel(`pending:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts', filter: `user_id=eq.${userId}` }, soon)
      .subscribe((status) => status === 'SUBSCRIBED' && soon())
    return () => {
      active = false
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [userId])

  return count
}
