export type MediaType = 'image' | 'video'

/** Where a post is in the agent's flow. Nothing reaches Instagram until you press "Post to Instagram". */
export type PostStatus =
  | 'concept'
  | 'concept_approved'
  | 'draft'
  | 'ready'
  | 'publishing'
  | 'published'
  | 'failed'
  | 'rejected'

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
  status: PostStatus
  campaign_id: string | null
  concept: Record<string, unknown> | null
  caption: string | null
  hashtags: string[]
  alt_text: string | null
  template_id: string | null
  template_fields: Record<string, unknown> | null
  scheduled_at: string | null
  ig_media_id: string | null
  permalink: string | null
  published_at: string | null
  publish_error: string | null
  slide_urls: string[] // carousels: every image in order, cover first
  slide_paths: string[]
}

export interface PostInput {
  title: string
  description: string
  post_date: string
  post_time?: string // HH:MM in your local time; empty for no set time
  file?: File | null
}

export interface BrandColors {
  primary: string
  secondary: string
  accent: string
  background: string
  text: string
}

export interface BrandKit {
  name: string
  niche: string
  audience: string
  voice: string
  dos: string[]
  donts: string[]
  colors: BrandColors
  heading_font: string
  body_font: string
  logo_url: string | null
  logo_path: string | null
  default_hashtags: string[]
  default_post_time: string // HH:MM or HH:MM:SS
  time_zone: string
}

export type CampaignStatus = 'researching' | 'planning' | 'concepts_ready' | 'creating' | 'review' | 'done' | 'error'

export interface Campaign {
  id: string
  user_id: string
  dates: string[]
  brief: string
  hook: string // the opening line the user wants the posts built around
  takeaway: string // the main point every post must carry
  instructions: string // how the agent should write and design the posts
  post_time: string | null
  image_urls: string[] // uploaded for this plan: backgrounds or inspiration
  image_paths: string[]
  status: CampaignStatus
  trend_report: Record<string, unknown> | null
  error: string | null
  created_at: string
  updated_at: string
}
