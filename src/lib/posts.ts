import { supabase, MEDIA_BUCKET } from './supabase'
import type { MediaType, Post, PostInput } from './types'

export const MAX_FILE_BYTES = 50 * 1024 * 1024

export function validateFile(file: File): string | null {
  if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
    return 'Only image or video files are allowed.'
  }
  if (file.size > MAX_FILE_BYTES) return 'File is larger than 50 MB.'
  return null
}

async function uploadFile(file: File) {
  const err = validateFile(file)
  if (err) throw new Error(err)
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) throw new Error('You are signed out. Sign in again to upload.')
  const ext = file.name.split('.').pop() || 'bin'
  // Files live in a folder named after the user id; storage policies only allow writes there
  const path = `${auth.user.id}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, {
    contentType: file.type,
  })
  if (error) throw error
  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path)
  const media_type: MediaType = file.type.startsWith('video/') ? 'video' : 'image'
  return { media_url: data.publicUrl, media_path: path, media_type }
}

async function removeFile(path: string | null) {
  if (!path) return
  await supabase.storage.from(MEDIA_BUCKET).remove([path])
}

export async function listPosts(): Promise<Post[]> {
  const { data, error } = await supabase
    .from('posts')
    .select('*')
    .order('post_date', { ascending: false })
    .order('created_at', { ascending: false })
  if (error) throw error
  return data as Post[]
}

export async function createPost(input: PostInput): Promise<Post> {
  const media = input.file ? await uploadFile(input.file) : null
  const { data, error } = await supabase
    .from('posts')
    .insert({
      title: input.title,
      description: input.description || null,
      post_date: input.post_date,
      ...(media ?? {}),
    })
    .select()
    .single()
  if (error) {
    if (media) await removeFile(media.media_path)
    throw error
  }
  return data as Post
}

export async function updatePost(existing: Post, input: PostInput): Promise<Post> {
  const media = input.file ? await uploadFile(input.file) : null
  const { data, error } = await supabase
    .from('posts')
    .update({
      title: input.title,
      description: input.description || null,
      post_date: input.post_date,
      ...(media ?? {}),
    })
    .eq('id', existing.id)
    .select()
    .single()
  if (error) {
    if (media) await removeFile(media.media_path)
    throw error
  }
  if (media) await removeFile(existing.media_path)
  return data as Post
}

export async function deletePost(post: Post): Promise<void> {
  const { error } = await supabase.from('posts').delete().eq('id', post.id)
  if (error) throw error
  await removeFile(post.media_path)
}
