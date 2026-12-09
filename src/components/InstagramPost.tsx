import { format, parseISO } from 'date-fns'
import { Bookmark, Heart, MessageCircle, MoreHorizontal, Send } from 'lucide-react'
import type { Profile } from '../lib/profile'
import type { Post } from '../lib/types'
import Avatar from './Avatar'
import Media from './Media'

export default function InstagramPost({ post, profile }: { post: Post; profile: Profile }) {
  return (
    <article className="bg-white border border-neutral-200 rounded-lg overflow-hidden w-full max-w-[470px] mx-auto">
      <header className="flex items-center gap-3 px-3 py-2.5">
        <Avatar profile={profile} size={32} />
        <span className="text-sm font-semibold flex-1 truncate">{profile.username}</span>
        <MoreHorizontal size={20} />
      </header>

      <div className="aspect-square w-full">
        <Media post={post} />
      </div>

      <div className="px-3 pt-2.5 pb-3 space-y-1.5">
        <div className="flex items-center gap-4">
          <Heart size={24} />
          <MessageCircle size={24} className="-scale-x-100" />
          <Send size={24} />
          <Bookmark size={24} className="ml-auto" />
        </div>
        <p className="text-sm font-semibold">0 likes</p>
        <p className="text-sm whitespace-pre-wrap break-words">
          <span className="font-semibold mr-1.5">{profile.username}</span>
          {post.description ? (
            post.description
          ) : (
            <span className="text-neutral-400">{post.title}</span>
          )}
        </p>
        <p className="text-[11px] uppercase tracking-wide text-neutral-500">
          {format(parseISO(post.post_date), 'MMMM d, yyyy')}
        </p>
      </div>
    </article>
  )
}
