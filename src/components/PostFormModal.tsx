import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Trash2, Upload, X } from 'lucide-react'
import { useEscape } from '../hooks/useEscape'
import { errorMessage } from '../lib/errors'
import { ACCEPTED_TYPES, createPost, deletePost, PostGoneError, timeOf, updatePost, validateFile } from '../lib/posts'
import type { Post } from '../lib/types'
import { MAX_CAPTION } from '../templates/fields.mjs'

interface Props {
  date: string // YYYY-MM-DD for new posts
  defaultTime?: string // HH:MM suggested for new posts
  post: Post | null // existing post when editing
  onClose: () => void
  onSaved: (post: Post | null) => void
  onGone: (id: string) => void // the post being edited no longer exists
}

export default function PostFormModal({ date, defaultTime, post, onClose, onSaved, onGone }: Props) {
  const [title, setTitle] = useState(post?.title ?? '')
  const [description, setDescription] = useState(post?.description ?? '')
  const [postDate, setPostDate] = useState(post?.post_date ?? date)
  const [postTime, setPostTime] = useState(timeOf(post?.scheduled_at) || (post ? '' : defaultTime ?? ''))
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const localUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => {
    if (localUrl) return () => URL.revokeObjectURL(localUrl)
  }, [localUrl])

  const dirty =
    file !== null ||
    title !== (post?.title ?? '') ||
    description !== (post?.description ?? '') ||
    postDate !== (post?.post_date ?? date) ||
    postTime !== (timeOf(post?.scheduled_at) || (post ? '' : defaultTime ?? ''))

  function close() {
    if (busy || (dirty && !confirm('Discard your changes?'))) return
    onClose()
  }
  useEscape(close)

  // A file dropped outside the upload box would otherwise replace the page
  useEffect(() => {
    const block = (e: DragEvent) => e.dataTransfer?.types.includes('Files') && e.preventDefault()
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])

  const previewUrl = localUrl ?? post?.media_url ?? null
  const previewIsVideo = file ? file.type.startsWith('video/') : post?.media_type === 'video'

  function pickFile(f: File | undefined) {
    if (!f) return
    const err = validateFile(f)
    if (err) {
      setError(err)
      return
    }
    setError(null)
    setFile(f)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setError('Title is required.')
    setBusy(true)
    setError(null)
    try {
      const input = { title: title.trim(), description: description.trim(), post_date: postDate, post_time: postTime, file }
      const saved = post ? await updatePost(post, input) : await createPost(input)
      onSaved(saved)
    } catch (e) {
      if (post && e instanceof PostGoneError) onGone(post.id)
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  async function remove() {
    if (!post || !confirm(`Delete "${post.title}"?`)) return
    setBusy(true)
    try {
      await deletePost(post)
      onSaved(null)
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <form
        onSubmit={submit}
        className="bg-white rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200">
          <h2 className="font-semibold">{post ? 'Edit post' : 'New post'}</h2>
          <button type="button" onClick={close} disabled={busy} className="text-neutral-500 hover:text-neutral-900">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-sm font-medium">Date</span>
              <input
                type="date"
                required
                value={postDate}
                onChange={(e) => setPostDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Time to post</span>
              <input
                type="time"
                value={postTime}
                onChange={(e) => setPostTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-sm font-medium">Title</span>
            <input
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Product launch teaser"
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="flex justify-between text-sm font-medium">
              Description / caption
              <span className="text-xs font-normal text-neutral-400">
                {description.length}/{MAX_CAPTION}
              </span>
            </span>
            <textarea
              rows={4}
              maxLength={MAX_CAPTION}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write a caption…"
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm resize-y"
            />
          </label>

          <div>
            <span className="text-sm font-medium">Image or video</span>
            <label
              className="mt-1 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-neutral-300 hover:border-neutral-400 cursor-pointer overflow-hidden"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                pickFile(e.dataTransfer.files[0])
              }}
            >
              {previewUrl ? (
                <div className="aspect-square w-full max-w-xs bg-neutral-100">
                  {previewIsVideo ? (
                    <video src={previewUrl} className="w-full h-full object-cover" controls playsInline />
                  ) : (
                    <img src={previewUrl} alt="" className="w-full h-full object-cover" />
                  )}
                </div>
              ) : (
                <div className="py-8 flex flex-col items-center gap-2 text-neutral-500">
                  <Upload size={24} />
                  <span className="text-sm">Click or drop a file (max 50 MB)</span>
                </div>
              )}
              {previewUrl && <span className="text-xs text-neutral-500 pb-2">Click to replace</span>}
              <input
                type="file"
                accept={ACCEPTED_TYPES}
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0])}
              />
            </label>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <div className="flex items-center gap-2 px-5 py-4 border-t border-neutral-200">
          {post && (
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              className="flex items-center gap-1.5 text-sm text-red-600 hover:text-red-700 disabled:opacity-50"
            >
              <Trash2 size={16} /> Delete
            </button>
          )}
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="ml-auto px-4 py-2 text-sm rounded-lg hover:bg-neutral-100 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-sm rounded-lg bg-neutral-900 text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            {busy ? 'Saving…' : post ? 'Save changes' : 'Create post'}
          </button>
        </div>
      </form>
    </div>
  )
}
