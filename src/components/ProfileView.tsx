import { useState } from 'react'
import { format } from 'date-fns'
import { Camera, Pencil, Play, X } from 'lucide-react'
import { useEscape } from '../hooks/useEscape'
import type { Profile } from '../lib/profile'
import type { Post } from '../lib/types'
import Avatar from './Avatar'
import InstagramPost from './InstagramPost'
import Media from './Media'

interface Props {
  posts: Post[]
  profile: Profile
  onProfileChange: (p: Profile) => boolean
}

function ProfileEditor({ profile, onSave, onClose }: { profile: Profile; onSave: (p: Profile) => boolean; onClose: () => void }) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState<string | null>(null)

  function close() {
    const dirty = (['username', 'name', 'bio', 'avatar'] as const).some((k) => draft[k] !== profile[k])
    if (dirty && !confirm('Discard your changes?')) return
    onClose()
  }
  useEscape(close)

  function pickAvatar(file: File | undefined) {
    if (!file || !file.type.startsWith('image/')) return
    // Downscale to keep localStorage small
    setError(null)
    const img = new Image()
    img.onerror = () => {
      URL.revokeObjectURL(img.src)
      setError("This browser can't open that image. Try a JPEG or PNG.")
    }
    img.onload = () => {
      const size = 480 // sharp in the large profile tile
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')!
      const s = Math.min(img.width, img.height)
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size)
      setDraft((d) => ({ ...d, avatar: canvas.toDataURL('image/jpeg', 0.85) }))
      URL.revokeObjectURL(img.src)
    }
    img.src = URL.createObjectURL(file)
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="bg-card rounded-xl w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Edit profile</h2>
          <button onClick={close} className="text-neutral-500 hover:text-neutral-900"><X size={20} /></button>
        </div>
        <label className="flex items-center gap-4 cursor-pointer">
          <Avatar profile={draft} size={64} />
          <span className="flex items-center gap-1.5 text-sm text-mint"><Camera size={16} /> Change photo</span>
          <input type="file" accept="image/*" className="hidden" onChange={(e) => {
            pickAvatar(e.target.files?.[0])
            e.target.value = '' // so picking the same file again still registers
          }} />
        </label>
        {(['username', 'name'] as const).map((k) => (
          <label key={k} className="block">
            <span className="text-sm font-medium capitalize">{k}</span>
            <input
              value={draft[k]}
              onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
          </label>
        ))}
        <label className="block">
          <span className="text-sm font-medium">Bio</span>
          <textarea
            rows={3}
            value={draft.bio}
            onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
            className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </label>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={close} className="px-4 py-2 text-sm rounded-lg hover:bg-neutral-100">Cancel</button>
          <button
            onClick={() => {
              if (onSave(draft)) onClose()
              else setError("Couldn't save: this browser's storage is full or blocked.")
            }}
            className="px-4 py-2 text-sm rounded-lg bg-sun text-ink hover:bg-sun/85"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ProfileView({ posts, profile, onProfileChange }: Props) {
  const [open, setOpen] = useState<Post | null>(null)
  const [editing, setEditing] = useState(false)
  useEscape(() => setOpen(null))
  const [today] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const stats = [
    { label: 'Coming up', value: posts.filter((p) => p.post_date >= today).length, color: 'text-mint' },
    { label: 'With images', value: posts.filter((p) => p.media_url && p.media_type !== 'video').length, color: 'text-lilac' },
    { label: 'With video', value: posts.filter((p) => p.media_url && p.media_type === 'video').length, color: 'text-peach' },
  ]

  return (
    <div className="max-w-[935px] mx-auto space-y-8">
      <header className="grid grid-cols-4 sm:grid-cols-[2fr_1fr_1fr_0.6fr] sm:grid-rows-[minmax(11rem,auto)_5rem] gap-2">
        <div className="col-span-4 sm:col-span-1 sm:row-span-2 min-w-0 bg-card rounded-xl p-6 sm:p-8 flex flex-col justify-center items-start gap-3">
          <p className="max-w-full truncate text-sun text-lg font-medium">{profile.username}</p>
          <h1 className="max-w-full break-words text-4xl sm:text-5xl leading-none">{profile.name}</h1>
          <p className="max-w-full break-words text-sm text-neutral-700 whitespace-pre-wrap">{profile.bio}</p>
          <button
            onClick={() => setEditing(true)}
            className="mt-2 flex items-center gap-1.5 text-sm font-semibold bg-sun text-ink hover:bg-sun/85 px-4 py-2 rounded-lg"
          >
            <Pencil size={14} /> Edit profile
          </button>
        </div>
        <div className="col-span-3 sm:col-span-2 h-44 sm:h-auto relative overflow-hidden rounded-xl bg-gradient-to-br from-[#5b4fe0] to-lilac">
          {profile.avatar ? (
            <img src={profile.avatar} alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center font-display font-bold text-7xl">
              {(profile.username || '?').charAt(0).toUpperCase()}
            </span>
          )}
        </div>
        <div className="bg-mint rounded-xl" />
        <div className="h-16 sm:h-auto bg-lilac rounded-xl flex items-center justify-center text-3xl" aria-hidden="true">👋</div>
        <div className="col-span-3 sm:col-span-2 bg-peach rounded-xl" />
      </header>

      <section className="space-y-3">
        <h2 className="text-2xl sm:text-3xl">Overview 👀</h2>
        <div className="grid sm:grid-cols-[1fr_3fr] gap-2">
          <div className="bg-sun text-ink rounded-xl p-5 text-center">
            <p className="font-display font-bold text-5xl">{posts.length}</p>
            <p className="text-xs font-semibold">{posts.length === 1 ? 'Post' : 'Posts'} in total</p>
          </div>
          <dl className="bg-card rounded-xl p-5 grid grid-cols-3 gap-3 items-center text-center">
            {stats.map(({ label, value, color }) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className={`text-xs ${color}`}>{label}</dt>
                <dd className="font-display font-bold text-2xl sm:text-3xl">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-2xl sm:text-3xl">Posts 📌</h2>
      {posts.length === 0 ? (
        <p className="bg-card rounded-xl text-center text-neutral-400 py-16 text-sm">No posts yet. Add some from the calendar.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {posts.map((p) => (
            <button key={p.id} onClick={() => setOpen(p)} className="relative aspect-square overflow-hidden rounded-xl group bg-neutral-100">
              <Media post={p} thumbnail />
              {p.media_type === 'video' && (
                <Play size={20} className="absolute top-2 right-2 text-white fill-white drop-shadow" />
              )}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors" />
            </button>
          ))}
        </div>
      )}

      </section>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(null)}
        >
          <button onClick={() => setOpen(null)} className="absolute top-4 right-4 text-white"><X size={28} /></button>
          <div className="w-full max-w-[470px] max-h-[90vh] overflow-y-auto">
            <InstagramPost key={open.id} post={open} profile={profile} />
          </div>
        </div>
      )}

      {editing && <ProfileEditor profile={profile} onSave={onProfileChange} onClose={() => setEditing(false)} />}
    </div>
  )
}
