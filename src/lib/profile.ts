import { useState } from 'react'
import type { User } from '@supabase/supabase-js'

export interface Profile {
  username: string
  name: string
  bio: string
  avatar: string // data URL, Google photo URL, or empty
}

const FALLBACK: Profile = { username: 'your.brand', name: 'Your Brand', bio: 'Planning great content ✨', avatar: '' }

/** Defaults come from the account; edits are saved per user in localStorage. */
function defaultsFor(user: User): Profile {
  const meta = user.user_metadata ?? {}
  return {
    ...FALLBACK,
    username: (meta.username ?? user.email?.split('@')[0] ?? FALLBACK.username).toLowerCase(),
    name: meta.full_name ?? meta.name ?? meta.username ?? FALLBACK.name,
    avatar: meta.avatar_url ?? meta.picture ?? '',
  }
}

function load(user: User): Profile {
  const base = defaultsFor(user)
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(keyFor(user)) || '{}') }
  } catch {
    return base
  }
}

const keyFor = (user: User) => `content-calendar-profile:${user.id}`

/** The caller must remount (key by user id) when the user changes. */
export function useProfile(user: User) {
  const [profile, setState] = useState(() => load(user))

  /** Returns false if the browser refused to store the profile. */
  const setProfile = (p: Profile) => {
    // Store only what differs from the Google account, so the rest keeps following it
    const defaults = defaultsFor(user)
    const edits = Object.fromEntries(Object.entries(p).filter(([k, v]) => v !== defaults[k as keyof Profile]))
    try {
      localStorage.setItem(keyFor(user), JSON.stringify(edits))
    } catch {
      return false
    }
    setState(p)
    return true
  }

  return [profile, setProfile] as const
}
