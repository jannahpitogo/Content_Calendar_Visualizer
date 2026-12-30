import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Check, ImagePlus, Trash2 } from 'lucide-react'
import { emptyBrandKit, FONTS, getBrandKit, saveBrandKit } from '../lib/brand'
import { errorMessage } from '../lib/errors'
import { loadFonts } from '../lib/fonts'
import type { BrandColors, BrandKit } from '../lib/types'
import { parseHashtags } from '../templates/fields.mjs'

const COLOR_LABELS: Record<keyof BrandColors, string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  accent: 'Accent',
  background: 'Background',
  text: 'Text',
}

const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

function timeZones() {
  try {
    return Intl.supportedValuesOf('timeZone')
  } catch {
    return ['UTC']
  }
}

const input = 'mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm'

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
      {children}
    </label>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  )
}

/** Text fields are edited as plain strings and turned into lists on save. */
interface Draft extends Omit<BrandKit, 'dos' | 'donts' | 'default_hashtags'> {
  dos: string
  donts: string
  default_hashtags: string
}

const toDraft = (k: BrandKit): Draft => ({
  ...k,
  dos: k.dos.join('\n'),
  donts: k.donts.join('\n'),
  default_hashtags: k.default_hashtags.join(' '),
})

const fromDraft = (d: Draft): BrandKit => ({
  ...d,
  name: d.name.trim(),
  niche: d.niche.trim(),
  audience: d.audience.trim(),
  voice: d.voice.trim(),
  dos: lines(d.dos).slice(0, 20),
  donts: lines(d.donts).slice(0, 20),
  default_hashtags: parseHashtags(d.default_hashtags),
})

export default function BrandKitView({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const [saved, setSaved] = useState<Draft | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [logo, setLogo] = useState<File | null>(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const zones = useMemo(() => timeZones(), [])
  const logoPreview = useMemo(() => (logo ? URL.createObjectURL(logo) : null), [logo])

  useEffect(() => {
    let active = true
    getBrandKit()
      .then((kit) => {
        if (!active) return
        const d = toDraft(kit ?? emptyBrandKit())
        setSaved(d)
        setDraft(d)
      })
      .catch((e) => active && setError(errorMessage(e)))
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (logoPreview) return () => URL.revokeObjectURL(logoPreview)
  }, [logoPreview])

  // Load the chosen fonts so the preview shows them, as the designs will
  const headingFont = draft?.heading_font
  const bodyFont = draft?.body_font
  useEffect(() => {
    if (headingFont && bodyFont) loadFonts(headingFont, bodyFont).catch(() => {})
  }, [headingFont, bodyFont])

  const dirty = Boolean(logo) || removeLogo || JSON.stringify(draft) !== JSON.stringify(saved)

  // The app asks before switching tabs with unsaved changes
  useEffect(() => {
    onDirtyChange(dirty)
    return () => onDirtyChange(false)
  }, [dirty, onDirtyChange])

  // Warn before leaving the page with unsaved changes
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  if (!draft) {
    return error ? (
      <div className="max-w-3xl mx-auto rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
        Couldn't load your brand kit: {error}
      </div>
    ) : (
      <p className="text-sm text-neutral-500">Loading brand kit…</p>
    )
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft({ ...draft, [key]: value })
    setJustSaved(false)
  }
  const setColor = (key: keyof BrandColors, value: string) => set('colors', { ...draft.colors, [key]: value })

  function pickLogo(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Use an image for the logo.')
    setError(null)
    setLogo(file)
    setRemoveLogo(false)
    setJustSaved(false)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    setBusy(true)
    setError(null)
    try {
      const kit = await saveBrandKit(fromDraft(draft), logo, removeLogo)
      const d = toDraft(kit)
      setSaved(d)
      setDraft(d)
      setLogo(null)
      setRemoveLogo(false)
      setJustSaved(true)
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }

  const shownLogo = logoPreview ?? (removeLogo ? null : draft.logo_url)
  const { colors } = draft

  return (
    <form onSubmit={submit} className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl font-semibold">Brand kit</h1>
          <p className="text-sm text-neutral-500">The agent uses this for every idea, caption and design.</p>
        </div>
        <button
          type="submit"
          disabled={busy || !dirty}
          className="flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-neutral-900 text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          {justSaved && !dirty ? <><Check size={16} /> Saved</> : busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      {error && <p className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
        <div className="space-y-6">
          <Section title="About your brand">
            <Field label="Brand name">
              <input value={draft.name} maxLength={100} onChange={(e) => set('name', e.target.value)} className={input} />
            </Field>
            <Field label="Niche" hint="What you post about, e.g. “home workouts for busy parents”">
              <input value={draft.niche} maxLength={500} onChange={(e) => set('niche', e.target.value)} className={input} />
            </Field>
            <Field label="Audience" hint="Who you're talking to: age, interests, what they struggle with">
              <textarea rows={3} value={draft.audience} maxLength={1000} onChange={(e) => set('audience', e.target.value)} className={input} />
            </Field>
          </Section>

          <Section title="Voice">
            <Field label="Tone of voice" hint="How your captions should sound, e.g. “warm, funny, no jargon”">
              <textarea rows={3} value={draft.voice} maxLength={2000} onChange={(e) => set('voice', e.target.value)} className={input} />
            </Field>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Do" hint="One rule per line">
                <textarea rows={4} value={draft.dos} onChange={(e) => set('dos', e.target.value)} className={input} placeholder={'Use short sentences\nEnd with a question'} />
              </Field>
              <Field label="Don't" hint="One rule per line">
                <textarea rows={4} value={draft.donts} onChange={(e) => set('donts', e.target.value)} className={input} placeholder={'No slang\nNo more than 2 emojis'} />
              </Field>
            </div>
          </Section>

          <Section title="Look">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {(Object.keys(COLOR_LABELS) as (keyof BrandColors)[]).map((k) => (
                <label key={k} className="block">
                  <span className="text-xs font-medium text-neutral-600">{COLOR_LABELS[k]}</span>
                  <span className="mt-1 flex items-center gap-2 rounded-lg border border-neutral-300 px-2 py-1.5">
                    <input type="color" value={colors[k]} onChange={(e) => setColor(k, e.target.value)} className="w-7 h-7 cursor-pointer bg-transparent" />
                    <span className="text-xs font-mono text-neutral-600">{colors[k]}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Heading font">
                <select value={draft.heading_font} onChange={(e) => set('heading_font', e.target.value)} className={input}>
                  {FONTS.map((f) => <option key={f}>{f}</option>)}
                </select>
              </Field>
              <Field label="Body font">
                <select value={draft.body_font} onChange={(e) => set('body_font', e.target.value)} className={input}>
                  {FONTS.map((f) => <option key={f}>{f}</option>)}
                </select>
              </Field>
            </div>
            <div>
              <span className="text-sm font-medium">Logo</span>
              <div className="mt-1 flex items-center gap-3">
                <label className="flex items-center justify-center w-20 h-20 rounded-lg border-2 border-dashed border-neutral-300 hover:border-neutral-400 cursor-pointer overflow-hidden bg-neutral-50">
                  {shownLogo ? <img src={shownLogo} alt="Logo" className="max-w-full max-h-full object-contain" /> : <ImagePlus size={22} className="text-neutral-400" />}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    className="hidden"
                    onChange={(e) => {
                      pickLogo(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                </label>
                <div className="text-xs text-neutral-500 space-y-1">
                  <p>PNG with a transparent background works best. Max 5 MB.</p>
                  {shownLogo && (
                    <button
                      type="button"
                      onClick={() => {
                        setLogo(null)
                        setRemoveLogo(Boolean(draft.logo_path))
                        setJustSaved(false)
                      }}
                      className="flex items-center gap-1 text-red-600 hover:text-red-700"
                    >
                      <Trash2 size={12} /> Remove logo
                    </button>
                  )}
                </div>
              </div>
            </div>
          </Section>

          <Section title="Posting defaults">
            <Field label="Default hashtags" hint="The agent adds these to every caption it writes. Separate with spaces.">
              <input value={draft.default_hashtags} onChange={(e) => set('default_hashtags', e.target.value)} className={input} placeholder="#yourbrand #smallbusiness" />
            </Field>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Usual posting time" hint="Filled in when you start a new plan">
                <input type="time" required value={draft.default_post_time} onChange={(e) => set('default_post_time', e.target.value)} className={input} />
              </Field>
              <Field label="Time zone">
                <select value={draft.time_zone} onChange={(e) => set('time_zone', e.target.value)} className={input}>
                  {(zones.includes(draft.time_zone) ? zones : [draft.time_zone, ...zones]).map((z) => <option key={z}>{z}</option>)}
                </select>
              </Field>
            </div>
          </Section>
        </div>

        {/* A rough preview of the colors and fonts; the Agent tab shows the real designs */}
        <aside className="lg:sticky lg:top-20 space-y-2">
          <p className="text-sm font-medium text-neutral-600">Preview</p>
          <div
            className="aspect-[4/5] rounded-xl border border-neutral-200 overflow-hidden flex flex-col justify-between p-6"
            style={{ background: colors.background, color: colors.text, fontFamily: `"${draft.body_font}", system-ui, sans-serif` }}
          >
            <div className="flex items-center justify-between">
              {shownLogo ? <img src={shownLogo} alt="" className="h-8 max-w-[120px] object-contain" /> : <span className="text-xs font-semibold opacity-60">{draft.name || 'Your brand'}</span>}
              <span className="w-8 h-1.5 rounded-full" style={{ background: colors.accent }} />
            </div>
            <div className="space-y-3">
              <p className="text-3xl leading-tight font-bold" style={{ fontFamily: `"${draft.heading_font}", system-ui, sans-serif`, color: colors.primary }}>
                3 tips your audience will save
              </p>
              <p className="text-sm opacity-80">{draft.niche || 'A short line of supporting text goes here.'}</p>
            </div>
            <span className="self-start text-xs font-semibold px-3 py-1.5 rounded-full" style={{ background: colors.secondary, color: colors.background }}>
              Learn more
            </span>
          </div>
        </aside>
      </div>
    </form>
  )
}
