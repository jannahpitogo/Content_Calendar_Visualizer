export type MediaType = 'image' | 'video'

export interface Post {
  id: string
  user_id: string
  title: string
  description: string | null
  post_date: string // YYYY-MM-DD
  media_url: string | null
  media_path: string | null
  media_type: MediaType | null
  thumb_url: string | null // small copy of an image; null for videos and older posts
  thumb_path: string | null
  created_at: string
}

export interface PostInput {
  title: string
  description: string
  post_date: string
  file?: File | null
}
