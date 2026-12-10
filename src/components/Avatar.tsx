import type { Profile } from '../lib/profile'

export default function Avatar({ profile, size = 32 }: { profile: Profile; size?: number }) {
  const initial = (profile.username || '?').charAt(0).toUpperCase()
  return (
    <div
      className="rounded-full p-[2px] bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 shrink-0"
      style={{ width: size, height: size }}
    >
      <div className="w-full h-full rounded-full bg-white p-[2px]">
        {profile.avatar ? (
          <img src={profile.avatar} alt="" referrerPolicy="no-referrer" className="w-full h-full rounded-full object-cover" />
        ) : (
          <div
            className="w-full h-full rounded-full bg-neutral-200 flex items-center justify-center font-semibold text-neutral-600"
            style={{ fontSize: size * 0.4 }}
          >
            {initial}
          </div>
        )}
      </div>
    </div>
  )
}
