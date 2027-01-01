import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Bookmark, ChevronLeft, ChevronRight, Heart, MessageCircle, MoreHorizontal, Send } from 'lucide-react'
import type { Profile } from '../lib/profile'
import type { Post } from '../lib/types'
import Avatar from './Avatar'
import Media from './Media'

export default function InstagramPost({ post, profile }: { post: Post; profile: Profile }) {
  const slides = post.slide_urls ?? []
  const [index, setIndex] = useState(0)
  const shown = Math.min(index, Math.max(0, slides.length - 1))
  // Agent designs are 4:5 portrait, like most Instagram feed posts; uploads (even on an agent post) keep the square crop
  const portrait = slides.length > 0
  return (
    <article className="bg-card border border-neutral-200 rounded-lg overflow-hidden w-full max-w-[470px] mx-auto">
      <header className="flex items-center gap-3 px-3 py-2.5">
        <Avatar profile={profile} size={32} />
        <span className="text-sm font-semibold flex-1 truncate">{profile.username}</span>
        <MoreHorizontal size={20} />
      </header>

      <div className={`relative w-full ${portrait ? 'aspect-[4/5]' : 'aspect-square'}`}>
        {slides.length > 1 ? (
          <>
            <img src={slides[shown]} alt={post.alt_text ?? post.title} className="w-full h-full object-cover" />
            {shown > 0 && (
              <button onClick={() => setIndex(shown - 1)} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 text-ink p-1 shadow" aria-label="Previous slide">
                <ChevronLeft size={16} />
              </button>
            )}
            {shown < slides.length - 1 && (
              <button onClick={() => setIndex(shown + 1)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 text-ink p-1 shadow" aria-label="Next slide">
                <ChevronRight size={16} />
              </button>
            )}
            <div className="absolute bottom-2 inset-x-0 flex justify-center gap-1">
              {slides.map((_, i) => (
                <span key={i} className={`w-1.5 h-1.5 rounded-full ${i === shown ? 'bg-white' : 'bg-white/50'}`} />
              ))}
            </div>
          </>
        ) : (
          <Media post={post} />
        )}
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
