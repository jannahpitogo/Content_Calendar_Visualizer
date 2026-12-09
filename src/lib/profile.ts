import { useEffect, useState } from 'react'

export interface Profile {
  username: string
  name: string
  bio: string
  avatar: string // data URL or empty
}

const KEY = 'content-calendar-profile'
const DEFAULT: Profile = { username: 'your.brand', name: 'Your Brand', bio: 'Planning great content ✨', avatar: '' }

export function useProfile() {
  const [profile, setProfile] = useState<Profile>(() => {
    try {
      return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
    } catch {
      return DEFAULT
    }
  })
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(profile))
  }, [profile])
  return [profile, setProfile] as const
}
