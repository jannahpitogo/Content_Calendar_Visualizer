import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isBefore,
  isSameMonth,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns'
import { ChevronLeft, ChevronRight, ImagePlus, Sparkles, X } from 'lucide-react'
import { useEscape } from '../hooks/useEscape'
import { AGENT_COMMAND, AGENT_MODE, MAX_PLAN_IMAGES, startCampaign, validatePlanImage } from '../lib/agent'
import { getBrandKit } from '../lib/brand'
import { errorMessage } from '../lib/errors'
import type { Campaign } from '../lib/types'

/** More dates means a longer run; Edge Functions stop after their time limit. */
const MAX_DATES = 14

interface Props {
  onClose: () => void
  onStarted: (campaign: Campaign) => void
  onOpenBrand: () => void
}

export default function NewCampaignModal({ onClose, onStarted, onOpenBrand }: Props) {
  const [today] = useState(() => startOfDay(new Date()))
  const [month, setMonth] = useState(() => startOfMonth(today))
  const [dates, setDates] = useState<string[]>([])
  const [brief, setBrief] = useState('')
  const [instructions, setInstructions] = useState('')
  const [hook, setHook] = useState('')
  const [takeaway, setTakeaway] = useState('')
  const [postTime, setPostTime] = useState('18:00')
  const [brandReady, setBrandReady] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [images, setImages] = useState<File[]>([])

  const previews = useMemo(() => images.map((f) => URL.createObjectURL(f)), [images])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  function addImages(list: FileList | null) {
    if (!list) return
    const next = [...images]
    for (const f of list) {
      const problem = validatePlanImage(f)
      if (problem) return setError(problem)
      if (next.length >= MAX_PLAN_IMAGES) return setError(`Add at most ${MAX_PLAN_IMAGES} images per plan.`)
      next.push(f)
    }
    setError(null)
    setImages(next)
  }

  useEffect(() => {
    let active = true
    getBrandKit()
      .then((kit) => {
        if (!active) return
        setBrandReady(Boolean(kit?.niche.trim()))
        if (kit) setPostTime(kit.default_post_time)
      })
      .catch((e) => active && setError(errorMessage(e)))
    return () => {
      active = false
    }
  }, [])

  function close() {
    if (busy || ((dates.length || brief.trim() || instructions.trim() || hook.trim() || takeaway.trim() || images.length) && !confirm('Discard this plan?'))) return
    onClose()
  }
  useEscape(close)

  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) }),
    [month],
  )

  function toggle(day: Date) {
    const key = format(day, 'yyyy-MM-dd')
    setError(null)
    if (dates.includes(key)) return setDates(dates.filter((d) => d !== key))
    if (dates.length >= MAX_DATES) return setError(`Pick at most ${MAX_DATES} dates per plan.`)
    setDates([...dates, key].sort())
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!dates.length) return setError('Pick at least one date.')
    setBusy(true)
    setError(null)
    try {
      onStarted(await startCampaign(dates, brief, postTime || null, images, instructions, hook, takeaway))
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form onSubmit={submit} className="bg-white rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200">
          <h2 className="font-semibold">New plan</h2>
          <button type="button" onClick={close} disabled={busy} className="text-neutral-500 hover:text-neutral-900">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {brandReady === false && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              The agent needs your brand kit first: at least your niche.{' '}
              <button type="button" onClick={onOpenBrand} className="font-semibold underline">
                Open Brand
              </button>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">
                Dates <span className="text-neutral-500 font-normal">({dates.length} of up to {MAX_DATES})</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMonth(addMonths(month, -1))}
                  disabled={!isBefore(startOfMonth(today), month)}
                  className="p-1 rounded hover:bg-neutral-100 disabled:opacity-30"
                  aria-label="Previous month"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="text-sm w-32 text-center">{format(month, 'MMMM yyyy')}</span>
                <button type="button" onClick={() => setMonth(addMonths(month, 1))} className="p-1 rounded hover:bg-neutral-100" aria-label="Next month">
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                <span key={d} className="text-[11px] text-neutral-400 py-1">{d}</span>
              ))}
              {days.map((day) => {
                const key = format(day, 'yyyy-MM-dd')
                const picked = dates.includes(key)
                const past = isBefore(day, today)
                return (
                  <button
                    type="button"
                    key={key}
                    disabled={past}
                    onClick={() => toggle(day)}
                    className={`h-9 rounded-md text-sm transition-colors ${
                      picked
                        ? 'bg-brand-600 text-white font-semibold'
                        : past
                          ? 'text-neutral-300'
                          : isSameMonth(day, month)
                            ? 'hover:bg-neutral-100'
                            : 'text-neutral-400 hover:bg-neutral-100'
                    }`}
                  >
                    {format(day, 'd')}
                  </button>
                )
              })}
            </div>
            {dates.length > 0 && (
              <p className="mt-2 text-xs text-neutral-500">{dates.map((d) => format(parseISO(d), 'MMM d')).join(' · ')}</p>
            )}
          </div>

          <label className="block">
            <span className="text-sm font-medium">Hook</span>
            <span className="block text-xs text-neutral-500">
              Optional. The opening line or idea that grabs attention. The agent builds the posts around it.
            </span>
            <input
              maxLength={300}
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              placeholder="e.g. Stop scrolling: your caption is costing you reach"
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Main takeaway</span>
            <span className="block text-xs text-neutral-500">
              Optional. The one thing people should remember. Every idea, caption and design is based on it.
            </span>
            <textarea
              rows={2}
              maxLength={1000}
              value={takeaway}
              onChange={(e) => setTakeaway(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm resize-y"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Goals, themes or notes</span>
            <span className="block text-xs text-neutral-500">Optional. E.g. “promote the December sale”, “more behind-the-scenes”.</span>
            <textarea
              rows={3}
              maxLength={4000}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm resize-y"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Instructions</span>
            <span className="block text-xs text-neutral-500">
              Optional. Rules the agent follows for these posts. E.g. “keep captions under 3 lines”, “always end with a question”.
            </span>
            <textarea
              rows={3}
              maxLength={4000}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm resize-y"
            />
          </label>

          <div>
            <span className="text-sm font-medium">
              Images <span className="text-neutral-500 font-normal">({images.length} of up to {MAX_PLAN_IMAGES})</span>
            </span>
            <span className="block text-xs text-neutral-500">
              Optional. Backgrounds for your carousels and posts, or inspiration. The agent decides which fits each post.
            </span>
            <div className="mt-1 flex flex-wrap gap-2">
              {previews.map((src, i) => (
                <div key={src} className="relative h-20 w-20 rounded-lg overflow-hidden bg-neutral-100">
                  <img src={src} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImages(images.filter((_, j) => j !== i))}
                    className="absolute top-0.5 right-0.5 rounded-full bg-black/60 p-0.5 text-white hover:bg-black"
                    aria-label="Remove image"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              {images.length < MAX_PLAN_IMAGES && (
                <label className="h-20 w-20 flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-neutral-300 hover:border-neutral-400 cursor-pointer text-neutral-500">
                  <ImagePlus size={20} />
                  <span className="text-[11px]">Add</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/gif,image/webp,image/avif"
                    className="hidden"
                    onChange={(e) => {
                      addImages(e.target.files)
                      e.target.value = ''
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          <label className="block">
            <span className="text-sm font-medium">Posting time</span>
            <input type="time" value={postTime} onChange={(e) => setPostTime(e.target.value)} className="mt-1 w-40 block rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
          </label>

          <p className="text-xs text-neutral-500">
            The agent researches trends, then suggests one idea per date.{' '}
            {AGENT_MODE === 'claude-code'
              ? `After you start the plan, run ${AGENT_COMMAND} in Claude Code to do the work. It uses your Claude subscription.`
              : 'It takes a minute or two, and each plan uses your Anthropic API credit.'}
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 px-5 py-4 border-t border-neutral-200">
          <button type="button" onClick={close} disabled={busy} className="px-4 py-2 text-sm rounded-lg hover:bg-neutral-100 disabled:opacity-50">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !dates.length || brandReady !== true}
            className="flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-neutral-900 text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            <Sparkles size={16} /> {busy ? 'Starting…' : 'Start plan'}
          </button>
        </div>
      </form>
    </div>
  )
}
