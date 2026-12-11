import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Check, Loader2, MessageSquare, RotateCcw, X } from 'lucide-react'
import { AGENT_COMMAND, reviseConcept, setConceptStatus, type AgentRun } from '../lib/agent'
import { errorMessage } from '../lib/errors'
import type { Post } from '../lib/types'
import { SPEC, type TemplateId } from '../templates/fields.mjs'

interface Concept {
  hook?: string
  angle?: string
  template?: string
  reason?: string
}

interface Props {
  post: Post
  /** The latest revision run for this idea, if any */
  run: AgentRun | null
  /** Claude Code mode: feedback was sent and the next /plan-posts will rewrite this idea */
  awaitingRewrite: boolean
  /** Reloads the plan, for changes that don't touch the post itself (feedback) */
  onChanged: () => void
}

export default function ConceptCard({ post, run, awaitingRewrite, onChanged }: Props) {
  const [giving, setGiving] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const concept = (post.concept ?? {}) as Concept
  const revising = run?.status === 'running' || (awaitingRewrite && post.status === 'concept')
  const decided = post.status !== 'concept'

  async function act(work: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await work()
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function sendFeedback() {
    if (!feedback.trim()) return
    if (await act(() => reviseConcept(post, feedback.trim()))) {
      setGiving(false)
      setFeedback('')
      onChanged()
    }
  }

  const tone =
    post.status === 'concept_approved'
      ? 'border-emerald-300 bg-emerald-50/40'
      : post.status === 'rejected'
        ? 'border-neutral-200 opacity-60'
        : 'border-neutral-200'

  return (
    <article className={`relative bg-white rounded-xl border p-4 flex flex-col gap-3 ${tone}`}>
      <header className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-neutral-700">{format(parseISO(post.post_date), 'EEE, MMM d')}</span>
        <span className="rounded-full bg-violet-100 text-violet-700 px-2 py-0.5 font-medium">
          {SPEC[concept.template as TemplateId]?.name ?? concept.template}
        </span>
      </header>

      <div className="space-y-1.5">
        <h3 className="font-semibold leading-snug">{post.title}</h3>
        {concept.hook && <p className="text-sm italic text-neutral-800">“{concept.hook}”</p>}
        {concept.angle && <p className="text-sm text-neutral-600">{concept.angle}</p>}
        {concept.reason && <p className="text-xs text-neutral-500">Why: {concept.reason}</p>}
      </div>

      {revising && (
        <div className="absolute inset-0 rounded-xl bg-white/85 flex items-center justify-center gap-2 px-4 text-center text-sm text-neutral-600">
          {awaitingRewrite ? (
            <span>
              Feedback saved. Run <code className="font-mono font-semibold text-neutral-900">{AGENT_COMMAND}</code> in Claude Code to rewrite this idea.
            </span>
          ) : (
            <>
              <Loader2 size={16} className="animate-spin" /> Rewriting with your feedback…
            </>
          )}
        </div>
      )}
      {run?.status === 'error' && !revising && post.status === 'concept' && (
        <p className="text-xs text-red-600">Last revision failed: {run.error}</p>
      )}

      {giving && (
        <div className="space-y-2">
          <textarea
            autoFocus
            rows={3}
            maxLength={2000}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="What should change? E.g. “make it funnier”, “focus on beginners”, “use the carousel”"
            className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button onClick={() => setGiving(false)} disabled={busy} className="px-3 py-1.5 text-sm rounded-lg hover:bg-neutral-100">
              Cancel
            </button>
            <button
              onClick={sendFeedback}
              disabled={busy || !feedback.trim()}
              className="px-3 py-1.5 text-sm rounded-lg bg-neutral-900 text-white hover:bg-neutral-700 disabled:opacity-50"
            >
              Rewrite idea
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}

      <footer className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {decided ? (
          <>
            <span className={`text-sm font-medium ${post.status === 'concept_approved' ? 'text-emerald-700' : 'text-neutral-500'}`}>
              {post.status === 'concept_approved' ? 'Approved' : 'Rejected'}
            </span>
            <button
              onClick={() => act(() => setConceptStatus(post.id, 'concept'))}
              disabled={busy}
              className="ml-auto flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 disabled:opacity-50"
            >
              <RotateCcw size={14} /> Undo
            </button>
          </>
        ) : (
          !giving && (
            <>
              <button
                onClick={() => act(() => setConceptStatus(post.id, 'concept_approved'))}
                disabled={busy || revising}
                className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check size={14} /> Approve
              </button>
              <button
                onClick={() => setGiving(true)}
                disabled={busy || revising}
                className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-neutral-300 hover:bg-neutral-50 disabled:opacity-50"
              >
                <MessageSquare size={14} /> Give input
              </button>
              <button
                onClick={() => act(() => setConceptStatus(post.id, 'rejected'))}
                disabled={busy || revising}
                className="ml-auto flex items-center gap-1 text-sm text-neutral-500 hover:text-red-600 disabled:opacity-50"
              >
                <X size={14} /> Reject
              </button>
            </>
          )
        )}
      </footer>
    </article>
  )
}
