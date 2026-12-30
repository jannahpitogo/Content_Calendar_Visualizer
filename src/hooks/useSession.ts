import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { endRecovery, isConfigured, isRecovering, supabase } from '../lib/supabase'

export function useSession() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(isConfigured)

  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    if (!isConfigured) return
    // Fires once with the stored session on subscribe, then on every change
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
      setRecovering(isRecovering(s?.user.id))
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  function finishRecovery() {
    endRecovery()
    setRecovering(false)
  }

  return { session, loading, recovering, finishRecovery }
}

export function signInWithGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })
}

/** Signs out this device only. Unlike the default, this also works offline. */
export function signOut() {
  return supabase.auth.signOut({ scope: 'local' })
}
