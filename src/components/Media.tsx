import type { Post } from '../lib/types'

export default function Media({ post, thumbnail = false }: { post: Post; thumbnail?: boolean }) {
  if (!post.media_url) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-neutral-100 text-neutral-400 text-sm p-4 text-center">
        {post.title}
      </div>
    )
  }
  if (post.media_type === 'video') {
    return (
      <video
        src={post.media_url}
        className="w-full h-full object-cover bg-black"
        controls={!thumbnail}
        muted={thumbnail}
        playsInline
        preload="metadata"
      />
    )
  }
  return (
    <img
      src={(thumbnail && post.thumb_url) || post.media_url}
      alt={post.alt_text ?? post.title}
      loading="lazy"
      className="w-full h-full object-cover"
    />
  )
}
