import { Pencil, Smartphone } from 'lucide-react'
import type { Profile } from '../lib/profile'
import type { Post } from '../lib/types'
import InstagramPost from './InstagramPost'

interface Props {
  post: Post | null
  profile: Profile
  onEdit: (post: Post) => void
}

export default function PreviewPanel({ post, profile, onEdit }: Props) {
  return (
    <aside className="bg-white rounded-xl border border-neutral-200 p-4 h-full min-h-0 flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold">Preview</h2>
        {post && (
          <button
            onClick={() => onEdit(post)}
            className="flex items-center gap-1.5 text-sm text-neutral-600 hover:text-neutral-900"
          >
            <Pencil size={14} /> Edit
          </button>
        )}
      </div>
      {post ? (
        <div className="min-h-0 overflow-y-auto">
          <p className="text-sm font-medium mb-3 text-neutral-700">{post.title}</p>
          <InstagramPost key={post.id} post={post} profile={profile} />
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-center text-neutral-400 gap-2 py-12">
          <Smartphone size={36} />
          <p className="text-sm">Click a post on the calendar to preview it here.</p>
        </div>
      )}
    </aside>
  )
}
