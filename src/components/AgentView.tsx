import { useCallback, useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { AlertTriangle, Check, Copy, ExternalLink, Loader2, Plus, RefreshCw, Sparkles, Terminal, Trash2 } from 'lucide-react'
import { useCampaign } from '../hooks/useCampaign'
import { AGENT_COMMAND, AGENT_MODE, AGENT_ONLY, awaitingRewrite, countUnfinishedDrafts, deleteCampaign, isStale, isStuck, listCampaigns, retryCampaign, type AgentRun } from '../lib/agent'
import { getBrandKit } from '../lib/brand'
import { loadFonts } from '../lib/fonts'
import { errorMessage } from '../lib/errors'
import type { BrandKit, Campaign, CampaignStatus } from '../lib/types'
import { mayLeave } from '../lib/unsaved'
import ConceptCard from './ConceptCard'
import DesignCard from './DesignCard'
import NewCampaignModal from './NewCampaignModal'

const STATUS: Record<CampaignStatus, { label: string; className: string }> = {
  researching: { label: 'Researching', className: 'bg-sky-100 text-sky-700' },
  planning: { label: 'Planning', className: 'bg-sky-100 text-sky-700' },
  concepts_ready: { label: 'Ideas ready', className: 'bg-brand-100 text-brand-700' },
  creating: { label: 'Creating', className: 'bg-sky-100 text-sky-700' },
  review: { label: 'Review posts', className: 'bg-brand-100 text-brand-700' },
  done: { label: 'Done', className: 'bg-emerald-100 text-emerald-700' },
  error: { label: 'Needs attention', className: 'bg-red-100 text-red-700' },
}

// Claude Opus 5.5 list prices per million tokens; check current pricing if these look off
const INPUT_PER_M = 4
const OUTPUT_PER_M = 20

function dateRange(dates: string[]) {
  if (!dates.length) return ''
  const sorted = [...dates].sort()
  const first = format(parseISO(sorted[0]), 'MMM d')
  const last = format(parseISO(sorted[sorted.length - 1]), 'MMM d')
  return sorted.length === 1 ? first : `${first} – ${last}`
}

/** Asks before deleting a plan, naming any drafts that go with it. */
async function confirmDelete(id: string, plan: string) {
  const drafts = await countUnfinishedDrafts(id)
  const lost = drafts ? `, its ideas and ${drafts} unapproved ${drafts === 1 ? 'draft' : 'drafts'}` : ' and its ideas'
  return confirm(`Delete ${plan}${lost}? Posts that already have images stay on your calendar.`)
}

/** The current time, updated while an API mode step could time out */
function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (AGENT_MODE !== 'api') return
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(t)
  }, [])
  return now
}

/** Only links to web pages are shown, never other URL schemes */
const isWebUrl = (url: string) => /^https?:\/\//i.test(url)

function Working({ run }: { run: AgentRun }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(t)
  }, [])
  const minutes = (now - new Date(run.created_at).getTime()) / 60000
  const label = run.kind === 'research' ? 'Researching trends on the web…' : 'Planning one idea per date…'
  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 flex items-center gap-2">
      <Loader2 size={16} className="animate-spin shrink-0" />
      <span>
        {label}
        {minutes > 4 && ' This is taking longer than usual. If it doesn’t finish in a few minutes, it will show an error you can retry.'}
      </span>
    </div>
  )
}

function CopyCommand() {
  const [copied, setCopied] = useState(false)
  return (
    <button
      onClick={() => {
        navigator.clipboard
          .writeText(AGENT_COMMAND)
          .then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
          .catch(() => {})
      }}
      className="inline-flex items-center gap-1.5 rounded-md bg-neutral-900 text-white px-2.5 py-1 font-mono text-xs hover:bg-neutral-700"
    >
      {AGENT_COMMAND} {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  )
}

/** Claude Code mode: the plan or some feedback is waiting for the next /plan-posts */
function WaitingForClaudeCode({ what }: { what: string }) {
  return (
    <div className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900 flex flex-wrap items-center gap-3">
      <Terminal size={16} className="shrink-0" />
      <span className="flex-1">
        {what} Open Claude Code in this project and run the command. This page updates by itself.
      </span>
      <CopyCommand />
    </div>
  )
}

function CampaignDetail({ id, onDeleted, onUpdate }: { id: string; onDeleted: () => void; onUpdate: (c: Campaign) => void }) {
  const { campaign, posts, runs, feedback, error, refresh } = useCampaign(id)
  // Keeps the status in the plan list up to date
  useEffect(() => {
    if (campaign) onUpdate(campaign)
  }, [campaign, onUpdate])

  // The brand kit and its fonts, for the design previews
  const [kit, setKit] = useState<BrandKit | null>(null)
  const [kitProblem, setKitProblem] = useState<string | null>(null)
  const [kitAttempt, setKitAttempt] = useState(0)
  useEffect(() => {
    let active = true
    getBrandKit()
      .then(async (k) => {
        if (k) await loadFonts(k.heading_font, k.body_font)
        if (!active) return
        setKit(k)
        setKitProblem(k ? null : 'Fill in your brand kit in the Brand tab to see the designs.')
      })
      .catch((e) => active && setKitProblem(`Couldn’t load your brand kit: ${errorMessage(e)}`))
    return () => {
      active = false
    }
  }, [kitAttempt])
  const now = useNow()
  const [section, setSection] = useState<'ideas' | 'posts' | 'trends'>('ideas')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  if (error) return <p className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">Couldn’t load this plan: {error}</p>
  if (!campaign) return <p className="text-sm text-neutral-500">Loading plan…</p>

  const stepRun = runs.find((r) => r.status === 'running' && !isStale(r.created_at, now) && !r.post_id && (r.kind === 'research' || r.kind === 'plan'))
  const latestRevision = (postId: string): AgentRun | null => {
    const last = runs.find((r) => r.post_id === postId && r.kind === 'revise')
    if (last?.status === 'running' && isStale(last.created_at, now)) return { ...last, status: 'error', error: 'It took too long and was stopped.' }
    return last ?? null
  }
  const stuck = !stepRun && isStuck(campaign, now)
  const ideas = posts.filter((p) => AGENT_ONLY.includes(p.status))
  const approved = ideas.filter((p) => p.status === 'concept_approved').length
  const drafts = posts.filter((p) => !AGENT_ONLY.includes(p.status) && p.template_id)
  const readyCount = drafts.filter((p) => p.status !== 'draft').length
  const waiting = ideas.filter((p) => p.status === 'concept').length
  const spent = runs.reduce((sum, r) => sum + (r.input_tokens * INPUT_PER_M + r.output_tokens * OUTPUT_PER_M) / 1e6, 0)
  const report = campaign.trend_report as { summary?: string; sources?: { url: string; title: string }[] } | null

  const tabs: (readonly ['ideas' | 'posts' | 'trends', string])[] = []
  if (ideas.length > 0 || drafts.length === 0) tabs.push(['ideas', `Post ideas${ideas.length ? ` (${ideas.length})` : ''}`])
  if (drafts.length > 0) tabs.push(['posts', `Posts (${readyCount}/${drafts.length} approved)`])
  if (report?.summary) tabs.push(['trends', 'Trend report'])
  const active = tabs.some(([k]) => k === section) ? section : (tabs[0]?.[0] ?? 'ideas')

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setActionError(null)
    try {
      await work()
    } catch (e) {
      setActionError(errorMessage(e))
    }
    setBusy(false)
  }

  async function remove() {
    setBusy(true)
    setActionError(null)
    try {
      if (!(await confirmDelete(id, 'this plan'))) return setBusy(false)
      await deleteCampaign(id)
      onDeleted()
    } catch (e) {
      setActionError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold">{dateRange(campaign.dates)}</h2>
            <span className={`text-xs font-medium rounded-full px-2 py-0.5 ${STATUS[campaign.status].className}`}>{STATUS[campaign.status].label}</span>
          </div>
          <p className="text-sm text-neutral-500">
            {campaign.dates.length} {campaign.dates.length === 1 ? 'date' : 'dates'}
            {campaign.post_time && ` · posting at ${campaign.post_time.slice(0, 5)}`}
            {spent > 0 && ` · about $${spent.toFixed(2)} of Claude usage so far`}
          </p>
          {campaign.brief && <p className="mt-1 text-sm text-neutral-700 whitespace-pre-wrap">{campaign.brief}</p>}
        </div>
        <button onClick={remove} disabled={busy || Boolean(stepRun)} className="flex items-center gap-1.5 text-sm text-neutral-500 hover:text-red-600 disabled:opacity-40">
          <Trash2 size={14} /> Delete plan
        </button>
      </div>

      {stepRun && <Working run={stepRun} />}

      {AGENT_MODE === 'claude-code' && (campaign.status === 'researching' || campaign.status === 'planning') && (
        <WaitingForClaudeCode
          what={campaign.status === 'researching' ? 'This plan is waiting for the agent.' : 'The research is done; the ideas are waiting for the agent.'}
        />
      )}
      {AGENT_MODE === 'claude-code' && campaign.status !== 'error' && ideas.some((p) => p.status === 'concept' && awaitingRewrite(feedback, p.id)) && (
        <WaitingForClaudeCode what="Some ideas have feedback waiting to be rewritten." />
      )}

      {campaign.status === 'error' && !stepRun && AGENT_MODE === 'claude-code' && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 flex flex-wrap items-center gap-3">
          <AlertTriangle size={16} className="shrink-0" />
          <span className="flex-1">{campaign.error ?? 'Something went wrong.'} Run the command in Claude Code to try again.</span>
          <CopyCommand />
        </div>
      )}
      {(campaign.status === 'error' || stuck) && !stepRun && AGENT_MODE === 'api' && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 flex flex-wrap items-center gap-3">
          <AlertTriangle size={16} className="shrink-0" />
          <span className="flex-1">{stuck ? 'The agent took too long and was stopped.' : (campaign.error ?? 'Something went wrong.')}</span>
          <button
            onClick={() => run(() => retryCampaign(campaign))}
            disabled={busy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
          >
            <RefreshCw size={14} /> Try again
          </button>
        </div>
      )}
      {actionError && <p className="text-sm text-red-600">{actionError}</p>}

      {tabs.length > 1 && (
        <div className="flex gap-1 border-b border-neutral-200 overflow-x-auto" role="tablist">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={active === key}
              onClick={() => key !== active && mayLeave() && setSection(key)}
              className={`px-4 py-2 text-sm font-medium whitespace-nowrap -mb-px border-b-2 ${
                active === key ? 'border-brand-500 text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {active === 'trends' && report?.summary && (
        <div className="bg-white rounded-xl border border-neutral-200 p-4 space-y-3">
          <p className="text-sm text-neutral-700 whitespace-pre-wrap">{report.summary}</p>
          {Boolean(report.sources?.length) && (
            <div>
              <p className="text-xs font-semibold text-neutral-500 uppercase tracking-wide mb-1">Sources</p>
              <ul className="space-y-1">
                {report.sources!.filter((s) => isWebUrl(s.url)).map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-600 hover:underline inline-flex items-center gap-1">
                      {s.title || s.url} <ExternalLink size={12} />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {active === 'ideas' && ideas.length > 0 && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold">Post ideas</h3>
            <p className="text-sm text-neutral-500">
              {approved} approved · {waiting} waiting for you
            </p>
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {ideas.map((p) => (
              <ConceptCard
                key={p.id}
                post={p}
                run={latestRevision(p.id)}
                awaitingRewrite={AGENT_MODE === 'claude-code' && awaitingRewrite(feedback, p.id)}
                onChanged={refresh}
              />
            ))}
          </div>
        </>
      )}

      {active === 'ideas' && approved > 0 && AGENT_MODE === 'claude-code' && (
        <WaitingForClaudeCode
          what={`${approved} approved ${approved === 1 ? 'idea is' : 'ideas are'} waiting for a caption and design.${waiting ? ' You can decide the rest first, or go ahead now.' : ''}`}
        />
      )}
      {active === 'ideas' && approved > 0 && AGENT_MODE === 'api' && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Creating designs automatically isn't built for API mode yet. Switch to Claude Code mode to continue.
        </p>
      )}

      {active === 'posts' && drafts.length > 0 && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold">Posts</h3>
            <p className="text-sm text-neutral-500">
              {readyCount} of {drafts.length} approved
            </p>
          </div>
          {kit ? (
            <div className="space-y-4">
              {drafts.map((p) => (
                <DesignCard
                  // A new version from the agent replaces the card, along with any unsaved edits
                  key={`${p.id}:${p.status}:${JSON.stringify([p.caption, p.hashtags, p.alt_text, p.template_fields])}`}
                  post={p}
                  kit={kit}
                  awaitingRewrite={AGENT_MODE === 'claude-code' && awaitingRewrite(feedback, p.id, 'design')}
                  onChanged={refresh}
                />
              ))}
            </div>
          ) : kitProblem ? (
            <p role="alert" className="text-sm text-red-600">
              {kitProblem}{' '}
              <button
                onClick={() => {
                  setKitProblem(null)
                  setKitAttempt((n) => n + 1)
                }}
                className="font-semibold underline"
              >
                Try again
              </button>
            </p>
          ) : (
            <p className="text-sm text-neutral-500">Loading designs…</p>
          )}
        </>
      )}
    </div>
  )
}

export default function AgentView({ onOpenBrand }: { onOpenBrand: () => void }) {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const list = await listCampaigns()
      setCampaigns(list)
      setSelectedId((id) => (id && list.some((c) => c.id === id) ? id : (list[0]?.id ?? null)))
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const now = useNow()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  async function removeFromList(c: Campaign) {
    setDeletingId(c.id)
    try {
      if (await confirmDelete(c.id, `the plan for ${dateRange(c.dates)}`)) {
        await deleteCampaign(c.id)
        await load()
      }
    } catch (e) {
      setError(errorMessage(e))
    }
    setDeletingId(null)
  }

  const updateOne = useCallback((c: Campaign) => {
    setCampaigns((list) => list?.map((x) => (x.id === c.id && x.updated_at !== c.updated_at ? c : x)) ?? list)
  }, [])

  return (
    <div className="max-w-6xl mx-auto grid lg:grid-cols-[260px_1fr] gap-6 items-start">
      <aside className="space-y-3">
        <button
          onClick={() => setCreating(true)}
          className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-neutral-900 text-white hover:bg-neutral-700"
        >
          <Plus size={16} /> New plan
        </button>
        {error && <p className="text-sm text-red-600">Couldn’t load plans: {error}</p>}
        {campaigns?.length === 0 && <p className="text-sm text-neutral-500 px-1">No plans yet.</p>}
        <nav className="space-y-1">
          {campaigns?.map((c) => (
            <div
              key={c.id}
              className={`group relative rounded-lg border transition-colors ${
                c.id === selectedId ? 'bg-white border-neutral-300 shadow-sm' : 'border-transparent hover:bg-white'
              }`}
            >
              <button onClick={() => c.id !== selectedId && mayLeave() && setSelectedId(c.id)} className="w-full text-left rounded-lg pl-3 pr-9 py-2">
                <span className="block text-sm font-medium">{dateRange(c.dates)}</span>
                <span className="block text-xs text-neutral-500">
                  {STATUS[c.status].label} · created {format(parseISO(c.created_at), 'MMM d')}
                </span>
              </button>
              <button
                onClick={() => removeFromList(c)}
                disabled={deletingId === c.id || (AGENT_MODE === 'api' && ['researching', 'planning', 'creating'].includes(c.status) && !isStuck(c, now))}
                aria-label={`Delete plan for ${dateRange(c.dates)}`}
                title="Delete plan"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-neutral-400 hover:text-red-600 hover:bg-red-50 focus:opacity-100 lg:opacity-0 group-hover:opacity-100 disabled:opacity-30 disabled:hover:text-neutral-400 disabled:hover:bg-transparent"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </nav>
      </aside>

      <section className="min-w-0">
        {selectedId ? (
          <CampaignDetail
            key={selectedId}
            id={selectedId}
            onDeleted={() => {
              setSelectedId(null)
              load()
            }}
            onUpdate={updateOne}
          />
        ) : (
          campaigns && (
            <div className="bg-white rounded-xl border border-neutral-200 py-16 px-6 text-center text-neutral-500 space-y-2">
              <Sparkles size={32} className="mx-auto text-brand-500" />
              <p className="font-medium text-neutral-800">Let the agent plan your posts</p>
              <p className="text-sm">Pick dates, and it researches trends and suggests one idea per date for you to approve.</p>
            </div>
          )
        )}
      </section>

      {creating && (
        <NewCampaignModal
          onClose={() => setCreating(false)}
          onOpenBrand={() => {
            setCreating(false)
            onOpenBrand()
          }}
          onStarted={(c) => {
            setCreating(false)
            setCampaigns((list) => [c, ...(list ?? [])])
            if (mayLeave()) setSelectedId(c.id)
          }}
        />
      )}
    </div>
  )
}
