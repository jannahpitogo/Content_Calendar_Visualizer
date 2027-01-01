import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Check, ChevronLeft, ChevronRight, Loader2, MessageSquare, Pencil, Plus, Trash2 } from 'lucide-react'
import { AGENT_COMMAND, AGENT_MODE, approveDesign, designFeedback, reopenDraft, saveDraft } from '../lib/agent'
import { errorMessage } from '../lib/errors'
import type { BrandKit, Post } from '../lib/types'
import { useUnsaved } from '../lib/unsaved'
import { fullCaption, MAX_CAPTION, parseHashtags, slideCount, SPEC, STYLES, type FieldSpec, type Slide, type Style, type TemplateFields, type TemplateId } from '../templates/fields.mjs'
import TemplatePreview from '../templates/TemplatePreview'

const STYLE_NAMES: Record<Style, string> = { light: 'Light', bold: 'Bold', dark: 'Dark' }
const input = 'w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm'

function Counter({ value, max }: { value: string; max: number }) {
  return <span className={`text-[11px] ${value.length > max ? 'text-red-600' : 'text-neutral-400'}`}>{value.length}/{max}</span>
}

/** One template field, edited according to its spec */
function FieldEditor({ name, spec, value, onChange }: { name: string; spec: FieldSpec; value: unknown; onChange: (v: unknown) => void }) {
  if (spec.type === 'text') {
    const v = typeof value === 'string' ? value : ''
    return (
      <label className="block">
        <span className="flex justify-between text-xs font-medium text-neutral-600">
          {spec.label} <Counter value={v} max={spec.max} />
        </span>
        <input value={v} onChange={(e) => onChange(e.target.value)} className={`mt-1 ${input}`} />
      </label>
    )
  }
  if (spec.type === 'list') {
    const items = Array.isArray(value) ? (value as string[]) : []
    return (
      <label className="block">
        <span className="text-xs font-medium text-neutral-600">
          {spec.label} <span className="font-normal text-neutral-400">(one per line, {spec.min}–{spec.max}, up to {spec.itemMax} characters each)</span>
        </span>
        <textarea rows={items.length + 1} value={items.join('\n')} onChange={(e) => onChange(e.target.value.split('\n'))} className={`mt-1 ${input}`} />
      </label>
    )
  }
  const slides = Array.isArray(value) ? (value as Slide[]) : []
  const set = (i: number, patch: Partial<Slide>) => onChange(slides.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  return (
    <div className="space-y-2">
      <span className="text-xs font-medium text-neutral-600">
        {spec.label} <span className="font-normal text-neutral-400">({spec.min}–{spec.max})</span>
      </span>
      {slides.map((s, i) => (
        <div key={`${name}-${i}`} className="rounded-lg border border-neutral-200 p-2 space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-neutral-500 w-6">{i + 1}</span>
            <input value={s.heading} onChange={(e) => set(i, { heading: e.target.value })} placeholder="Heading" className={input} />
            <button
              type="button"
              onClick={() => onChange(slides.filter((_, j) => j !== i))}
              disabled={slides.length <= spec.min}
              className="p-1 text-neutral-400 hover:text-red-600 disabled:opacity-30"
              aria-label="Remove slide"
            >
              <Trash2 size={14} />
            </button>
          </div>
          <textarea rows={2} value={s.body} onChange={(e) => set(i, { body: e.target.value })} placeholder="Text" className={input} />
        </div>
      ))}
      {slides.length < spec.max && (
        <button type="button" onClick={() => onChange([...slides, { heading: '', body: '' }])} className="flex items-center gap-1 text-xs text-blue-600">
          <Plus size={12} /> Add slide
        </button>
      )}
    </div>
  )
}

interface Props {
  post: Post
  kit: BrandKit
  /** Claude Code mode: feedback was sent and the next /plan-posts will redo this draft */
  awaitingRewrite: boolean
  /** Reloads the plan, for changes that don't touch the post itself (feedback) */
  onChanged: () => void
}

export default function DesignCard({ post, kit, awaitingRewrite, onChanged }: Props) {
  const templateId = (post.template_id ?? 'quote') as TemplateId
  const spec = SPEC[templateId]
  const [fields, setFields] = useState<TemplateFields>(() => ({ _style: 'light', ...(post.template_fields as TemplateFields | null) }))
  const [caption, setCaption] = useState(post.caption ?? '')
  const [hashtags, setHashtags] = useState(post.hashtags.join(' '))
  const [altText, setAltText] = useState(post.alt_text ?? '')
  const [slide, setSlide] = useState(0)
  const [giving, setGiving] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState<null | 'save' | 'approve' | 'other'>(null)
  const [error, setError] = useState<string | null>(null)

  const editable = post.status === 'draft' && !awaitingRewrite
  const original = { _style: 'light', ...(post.template_fields as TemplateFields | null) }
  const dirty =
    JSON.stringify(fields) !== JSON.stringify(original) ||
    caption !== (post.caption ?? '') ||
    hashtags !== post.hashtags.join(' ') ||
    altText !== (post.alt_text ?? '')
  useUnsaved(dirty || (giving && feedback.trim() !== ''))
  const slides = slideCount(templateId, fields)
  const shownSlide = Math.min(slide, slides - 1)
  const edits = () => ({ caption, hashtags: parseHashtags(hashtags), alt_text: altText, template_fields: fields })
  const captionLength = fullCaption(caption, parseHashtags(hashtags)).length

  async function act(kind: 'save' | 'approve' | 'other', work: () => Promise<unknown>) {
    setBusy(kind)
    setError(null)
    try {
      await work()
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setBusy(null)
    }
  }

  // Approving saves your edits first, then draws and uploads the final images
  const approve = () =>
    act('approve', async () => {
      const saved = dirty ? await saveDraft(post, edits()) : post
      await approveDesign(saved, kit)
    })

  const sendFeedback = async () => {
    if (await act('other', () => designFeedback(post, feedback.trim()))) {
      setGiving(false)
      setFeedback('')
      onChanged()
    }
  }

  return (
    <article className="bg-white rounded-xl border border-neutral-200 p-4 grid md:grid-cols-[minmax(0,320px)_1fr] gap-5">
      <div className="space-y-2">
        <TemplatePreview templateId={templateId} fields={fields} kit={kit} slide={shownSlide} />
        {slides > 1 && (
          <div className="flex items-center justify-center gap-3 text-sm">
            <button onClick={() => setSlide(Math.max(0, shownSlide - 1))} disabled={shownSlide === 0} className="p-1 rounded hover:bg-neutral-100 disabled:opacity-30" aria-label="Previous slide">
              <ChevronLeft size={16} />
            </button>
            <span className="text-neutral-500">
              Slide {shownSlide + 1} of {slides}
            </span>
            <button onClick={() => setSlide(Math.min(slides - 1, shownSlide + 1))} disabled={shownSlide === slides - 1} className="p-1 rounded hover:bg-neutral-100 disabled:opacity-30" aria-label="Next slide">
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        {editable && (
          <div className="flex justify-center gap-1">
            {STYLES.map((s) => (
              <button
                key={s}
                onClick={() => setFields({ ...fields, _style: s })}
                className={`px-3 py-1 text-xs rounded-full border ${fields._style === s ? 'bg-neutral-900 text-white border-neutral-900' : 'border-neutral-300 hover:bg-neutral-50'}`}
              >
                {STYLE_NAMES[s]}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="min-w-0 space-y-3">
        <header className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{format(parseISO(post.post_date), 'EEE, MMM d')}</span>
          <span className="text-xs rounded-full bg-brand-100 text-brand-700 px-2 py-0.5 font-medium">{spec?.name ?? templateId}</span>
          {post.status === 'ready' && <span className="text-xs rounded-full bg-emerald-100 text-emerald-700 px-2 py-0.5 font-medium">Ready to post</span>}
          <span className="text-sm text-neutral-500 truncate">{post.title}</span>
        </header>

        {awaitingRewrite && post.status === 'draft' && (
          <p className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900">
            Feedback saved. Run <code className="font-mono font-semibold">{AGENT_COMMAND}</code> in Claude Code to rewrite this post.
          </p>
        )}

        {editable ? (
          <>
            <label className="block">
              <span className="flex justify-between text-xs font-medium text-neutral-600">
                Caption
                <span className={`text-[11px] ${captionLength > MAX_CAPTION ? 'text-red-600' : 'text-neutral-400'}`}>
                  {captionLength}/{MAX_CAPTION} with hashtags
                </span>
              </span>
              <textarea rows={6} value={caption} maxLength={MAX_CAPTION} onChange={(e) => setCaption(e.target.value)} className={`mt-1 ${input}`} />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-neutral-600">Hashtags</span>
              <input value={hashtags} onChange={(e) => setHashtags(e.target.value)} className={`mt-1 ${input}`} />
            </label>
            <details className="rounded-lg border border-neutral-200">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium select-none">Text on the image</summary>
              <div className="px-3 pb-3 space-y-3">
                {spec &&
                  Object.entries(spec.fields).map(([name, f]) => (
                    <FieldEditor key={name} name={name} spec={f} value={fields[name]} onChange={(v) => setFields({ ...fields, [name]: v as string })} />
                  ))}
              </div>
            </details>
            <label className="block">
              <span className="text-xs font-medium text-neutral-600">Alt text (for screen readers)</span>
              <textarea rows={2} value={altText} maxLength={1000} onChange={(e) => setAltText(e.target.value)} className={`mt-1 ${input}`} />
            </label>
          </>
        ) : (
          <p className="text-sm whitespace-pre-wrap text-neutral-800">{fullCaption(post.caption ?? '', post.hashtags)}</p>
        )}

        {giving && (
          <div className="space-y-2">
            <textarea
              autoFocus
              rows={3}
              maxLength={2000}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="What should change? E.g. “shorter caption”, “mention the 31st deadline”, “less formal”"
              className={input}
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setGiving(false)} className="px-3 py-1.5 text-sm rounded-lg hover:bg-neutral-100">
                Cancel
              </button>
              <button onClick={sendFeedback} disabled={!feedback.trim() || busy !== null} className="px-3 py-1.5 text-sm rounded-lg bg-neutral-900 text-white disabled:opacity-50">
                Send to agent
              </button>
            </div>
          </div>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}

        <footer className="flex flex-wrap items-center gap-2 pt-1">
          {editable && !giving && (
            <>
              <button
                onClick={approve}
                disabled={busy !== null}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy === 'approve' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                {busy === 'approve' ? 'Creating images…' : 'Approve'}
              </button>
              {dirty && (
                <button
                  onClick={() => act('save', () => saveDraft(post, edits()))}
                  disabled={busy !== null}
                  className="px-3 py-1.5 text-sm rounded-lg border border-neutral-300 hover:bg-neutral-50 disabled:opacity-50"
                >
                  {busy === 'save' ? 'Saving…' : 'Save changes'}
                </button>
              )}
              {AGENT_MODE === 'claude-code' && (
                <button
                  onClick={() => setGiving(true)}
                  disabled={busy !== null || dirty}
                  title={dirty ? 'Save or undo your edits first' : undefined}
                  className="ml-auto flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-neutral-300 hover:bg-neutral-50 disabled:opacity-50"
                >
                  <MessageSquare size={14} /> Give input
                </button>
              )}
            </>
          )}
          {post.status === 'ready' && (
            <button
              onClick={() => act('other', () => reopenDraft(post))}
              disabled={busy !== null}
              className="flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 disabled:opacity-50"
            >
              <Pencil size={14} /> Edit again
            </button>
          )}
        </footer>
      </div>
    </article>
  )
}
