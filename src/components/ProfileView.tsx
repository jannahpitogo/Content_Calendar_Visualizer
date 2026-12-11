import { useState } from 'react'
import { Camera, Grid3x3, Pencil, Play, X } from 'lucide-react'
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
      const size = 200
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
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="bg-white rounded-xl w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Edit profile</h2>
          <button onClick={close} className="text-neutral-500 hover:text-neutral-900"><X size={20} /></button>
        </div>
        <label className="flex items-center gap-4 cursor-pointer">
          <Avatar profile={draft} size={64} />
          <span className="flex items-center gap-1.5 text-sm text-blue-600"><Camera size={16} /> Change photo</span>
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
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={close} className="px-4 py-2 text-sm rounded-lg hover:bg-neutral-100">Cancel</button>
          <button
            onClick={() => {
              if (onSave(draft)) onClose()
              else setError("Couldn't save: this browser's storage is full or blocked.")
            }}
            className="px-4 py-2 text-sm rounded-lg bg-neutral-900 text-white hover:bg-neutral-700"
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

  return (
    <div className="max-w-[935px] mx-auto bg-white rounded-xl border border-neutral-200">
      <header className="flex items-center gap-6 sm:gap-16 px-4 sm:px-12 py-8">
        <Avatar profile={profile} size={window.innerWidth < 640 ? 80 : 150} />
        <div className="space-y-4 min-w-0">
          <div className="flex items-center gap-4 flex-wrap">
            <h1 className="text-xl truncate">{profile.username}</h1>
            <button
              onClick={() => setEditing(true)}
              className="flex items-center gap-1.5 text-sm font-semibold bg-neutral-100 hover:bg-neutral-200 px-4 py-1.5 rounded-lg"
            >
              <Pencil size={14} /> Edit profile
            </button>
          </div>
          <div className="flex gap-8 text-sm">
            <span><b>{posts.length}</b> posts</span>
            <span><b>0</b> followers</span>
            <span><b>0</b> following</span>
          </div>
          <div className="text-sm">
            <p className="font-semibold">{profile.name}</p>
            <p className="whitespace-pre-wrap">{profile.bio}</p>
          </div>
        </div>
      </header>

      <div className="border-t border-neutral-200 flex justify-center">
        <span className="flex items-center gap-1.5 text-xs font-semibold tracking-widest uppercase py-3 border-t border-neutral-900 -mt-px">
          <Grid3x3 size={12} /> Posts
        </span>
      </div>

      {posts.length === 0 ? (
        <p className="text-center text-neutral-400 py-16 text-sm">No posts yet. Add some from the calendar.</p>
      ) : (
        <div className="grid grid-cols-3 gap-1">
          {posts.map((p) => (
            <button key={p.id} onClick={() => setOpen(p)} className="relative aspect-square overflow-hidden group bg-neutral-100">
              <Media post={p} thumbnail />
              {p.media_type === 'video' && (
                <Play size={20} className="absolute top-2 right-2 text-white fill-white drop-shadow" />
              )}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors" />
            </button>
          ))}
        </div>
      )}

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
