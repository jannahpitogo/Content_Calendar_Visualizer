import type { Post } from '../lib/types'

export default function Media({ post, controls = true }: { post: Post; controls?: boolean }) {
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
        controls={controls}
        muted={!controls}
        playsInline
        preload="metadata"
      />
    )
  }
  return <img src={post.media_url} alt={post.title} className="w-full h-full object-cover" />
}
