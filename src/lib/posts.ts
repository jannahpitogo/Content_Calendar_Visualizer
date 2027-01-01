import { stripMetadata } from './metadata'
import { supabase, MEDIA_BUCKET } from './supabase'
import { makeThumbnail } from './thumbnail'
import type { MediaType, Post, PostInput } from './types'
import { splitCaption } from '../templates/fields.mjs'

export const MAX_FILE_BYTES = 50 * 1024 * 1024

// Keep in sync with the bucket's allowed_mime_types in supabase/
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
}

/** The file extension the app stores a type under, or undefined if the type isn't allowed. */
export const extensionFor = (type: string) => (Object.hasOwn(EXTENSIONS, type) ? EXTENSIONS[type] : undefined)

export const ACCEPTED_TYPES = Object.keys(EXTENSIONS).join(',')

export function validateFile(file: File): string | null {
  if (!Object.hasOwn(EXTENSIONS, file.type)) {
    return 'Use a JPEG, PNG, GIF, WebP or AVIF image, or an MP4, M4V, WebM or MOV video.'
  }
  if (file.size > MAX_FILE_BYTES) return 'File is larger than 50 MB.'
  return null
}

// File names are random and never reused, so browsers can cache them for a year
const CACHE_SECONDS = '31536000'

const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / 1e6))

/** Explains a full account before uploading. The database enforces the limit, so a failed check is ignored. */
async function checkSpace(size: number) {
  const { data } = await supabase.rpc('my_storage').maybeSingle<{ used_bytes: number; max_bytes: number }>()
  if (!data || data.used_bytes + size <= data.max_bytes) return
  const free = Math.max(0, Math.floor((data.max_bytes - data.used_bytes) / 1e6))
  throw new Error(
    `There isn’t enough space: this needs ${megabytes(size)} MB and you have ${free} of your ${megabytes(data.max_bytes)} MB left. Delete some posts with images or videos to free up space.`,
  )
}

export async function store(path: string, body: Blob, contentType: string) {
  await checkSpace(body.size)
  const bucket = supabase.storage.from(MEDIA_BUCKET)
  const { error } = await bucket.upload(path, body, { contentType, cacheControl: CACHE_SECONDS })
  if (error) throw error
  return bucket.getPublicUrl(path).data.publicUrl
}

async function uploadFile(file: File) {
  const err = validateFile(file)
  if (err) throw new Error(err)
  // The stored session is enough here: storage policies verify the user on the server
  const { data: auth } = await supabase.auth.getSession()
  if (!auth.session) throw new Error('You are signed out. Sign in again to upload.')
  // Files live in a folder named after the user id; storage policies only allow writes there
  const name = `${auth.session.user.id}/${crypto.randomUUID()}`
  const media_type: MediaType = file.type.startsWith('video/') ? 'video' : 'image'
  const media_path = `${name}.${EXTENSIONS[file.type]}`
  const media_url = await store(media_path, await stripMetadata(file), file.type)

  let thumb_path: string | null = null
  let thumb_url: string | null = null
  const thumb = media_type === 'image' ? await makeThumbnail(file) : null
  if (thumb) {
    try {
      thumb_url = await store(`${name}_thumb.jpg`, thumb, 'image/jpeg')
      thumb_path = `${name}_thumb.jpg`
    } catch (e) {
      console.warn("Couldn't upload the thumbnail; the full image will be shown instead", e)
    }
  }
  return { media_url, media_path, media_type, thumb_url, thumb_path }
}

export async function removeFiles(...paths: (string | null)[]) {
  const wanted = [...new Set(paths.filter((p): p is string => Boolean(p)))]
  if (!wanted.length) return
  // The post is already saved or deleted by now, so report leftover files without failing
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).remove(wanted)
  if (error || data.length < wanted.length) {
    console.warn("Couldn't delete some files from storage", wanted, error ?? '')
  }
}

/** Turns a date and a local HH:MM into the stored timestamp, or null when no time was chosen. */
export function toScheduledAt(date: string, time?: string): string | null {
  if (!time) return null
  const d = new Date(`${date}T${time}`)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** The local HH:MM of a stored timestamp, for a time input. */
export function timeOf(scheduledAt: string | null | undefined): string {
  if (!scheduledAt) return ''
  const d = new Date(scheduledAt)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const PAGE = 1000

export async function listPosts(): Promise<Post[]> {
  // Supabase caps each response (1,000 rows by default), so read in pages
  const posts: Post[] = []
  for (;;) {
    const { data, error } = await supabase
      .from('posts')
      .select('*')
      .order('post_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id')
      .range(posts.length, posts.length + PAGE - 1)
    if (error) throw error
    posts.push(...(data as Post[]))
    if (data.length < PAGE) return posts
  }
}

/**
 * True only if the database turned the write down. After a lost connection or a server error the
 * row may have been saved and point at the new files, so they must be kept.
 */
export const wasRefused = (status: number) => status >= 400 && status < 500

export async function createPost(input: PostInput): Promise<Post> {
  const media = input.file ? await uploadFile(input.file) : null
  const { data, error, status } = await supabase
    .from('posts')
    .insert({
      title: input.title,
      description: input.description || null,
      post_date: input.post_date,
      scheduled_at: toScheduledAt(input.post_date, input.post_time),
      ...(media ?? {}),
    })
    .select()
    .single()
  if (error) {
    if (media && wasRefused(status)) await removeFiles(media.media_path, media.thumb_path)
    throw error
  }
  return data as Post
}

export class PostGoneError extends Error {
  constructor() {
    super('This post was deleted somewhere else, so it can’t be saved. Copy anything you need, then close this form.')
  }
}

export async function updatePost(existing: Post, input: PostInput): Promise<Post> {
  const media = input.file ? await uploadFile(input.file) : null
  // The post may have been given another file since the form was opened
  const current = media
    ? (await supabase.from('posts').select('media_path, thumb_path, slide_paths').eq('id', existing.id).maybeSingle()).data
    : null
  const { data, error, status } = await supabase
    .from('posts')
    .update({
      title: input.title,
      description: input.description || null,
      // Agent posts also keep the caption and hashtags apart; the Agent tab edits those
      ...(existing.caption !== null ? splitCaption(input.description) : {}),
      post_date: input.post_date,
      scheduled_at: toScheduledAt(input.post_date, input.post_time),
      // A new file replaces every image, including an agent carousel's slides
      ...(media ? { ...media, slide_urls: [], slide_paths: [] } : {}),
    })
    .eq('id', existing.id)
    .select()
    .maybeSingle()
  if (error || !data) {
    // No error and no row means the post is gone, so nothing points at the new files
    if (media && (!error || wasRefused(status))) await removeFiles(media.media_path, media.thumb_path)
    throw error ?? new PostGoneError()
  }
  if (media) {
    const old = current ?? existing
    await removeFiles(old.media_path, old.thumb_path, ...(old.slide_paths ?? []))
  }
  return data as Post
}

export async function deletePost(post: Post): Promise<void> {
  // Ask for the deleted row: its files may differ from the copy this tab has
  const { data, error } = await supabase.from('posts').delete().eq('id', post.id).select('media_path, thumb_path, slide_paths')
  if (error) throw error
  for (const row of data) await removeFiles(row.media_path, row.thumb_path, ...(row.slide_paths ?? []))
}
