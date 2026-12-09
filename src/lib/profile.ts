import { useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'

export interface Profile {
  username: string
  name: string
  bio: string
  avatar: string // data URL, Google photo URL, or empty
}

const FALLBACK: Profile = { username: 'your.brand', name: 'Your Brand', bio: 'Planning great content ✨', avatar: '' }

/** Defaults come from the Google account; edits are saved per user in localStorage. */
function defaultsFor(user: User | null): Profile {
  if (!user) return FALLBACK
  const meta = user.user_metadata ?? {}
  return {
    ...FALLBACK,
    username: (user.email?.split('@')[0] ?? FALLBACK.username).toLowerCase(),
    name: meta.full_name ?? meta.name ?? FALLBACK.name,
    avatar: meta.avatar_url ?? meta.picture ?? '',
  }
}

function load(user: User | null): Profile {
  const base = defaultsFor(user)
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(keyFor(user)) || '{}') }
  } catch {
    return base
  }
}

const keyFor = (user: User | null) => `content-calendar-profile:${user?.id ?? 'guest'}`

export function useProfile(user: User | null) {
  const [state, setState] = useState(() => ({ userId: user?.id, profile: load(user) }))

  // Reload when a different user signs in
  const profile = state.userId === user?.id ? state.profile : load(user)
  useEffect(() => {
    if (state.userId !== user?.id) setState({ userId: user?.id, profile: load(user) })
  }, [user, state.userId])

  const setProfile = (p: Profile) => {
    setState({ userId: user?.id, profile: p })
    localStorage.setItem(keyFor(user), JSON.stringify(p))
  }

  return [profile, setProfile] as const
}
