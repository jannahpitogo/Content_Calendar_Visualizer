// Checks and trims template text. Shared by the app (TypeScript) and scripts/agent-db.mjs (Node).
import SPEC from './spec.json' with { type: 'json' }

export { SPEC }

/** Most background images one design can use */
export const MAX_BACKGROUNDS = 8

/** Color treatments for a design, chosen in the review screen */
export const STYLES = ['light', 'bold', 'dark']

const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/**
 * Returns { fields, problems }. Text is trimmed and over-long text is cut to its limit (and reported).
 * `problems` lists what must be fixed: missing fields, or lists with too few items.
 */
export function cleanFields(templateId, raw) {
  const spec = SPEC[templateId]
  if (!spec) return { fields: null, problems: [`Unknown template "${templateId}"`] }
  const input = raw && typeof raw === 'object' ? raw : {}
  const fields = {}
  const problems = []
  const cut = (value, max, name) => {
    if (value.length > max) problems.push(`${name} is ${value.length} characters; the limit is ${max} (it was cut)`)
    return value.slice(0, max)
  }

  for (const [name, f] of Object.entries(spec.fields)) {
    const value = input[name]
    if (f.type === 'text') {
      const v = cut(text(value), f.max, name)
      if (!v && !f.optional) problems.push(`${name} is missing`)
      if (v || !f.optional) fields[name] = v
    } else if (f.type === 'list') {
      const items = (Array.isArray(value) ? value : []).map(text).filter(Boolean).slice(0, f.max)
      if (items.length < f.min) problems.push(`${name} needs at least ${f.min} items`)
      fields[name] = items.map((item, i) => cut(item, f.itemMax, `${name}[${i}]`))
    } else if (f.type === 'slides') {
      const slides = (Array.isArray(value) ? value : [])
        .map((s) => ({ heading: text(s?.heading), body: text(s?.body) }))
        .filter((s) => s.heading || s.body)
        .slice(0, f.max)
      if (slides.length < f.min) problems.push(`${name} needs at least ${f.min} slides`)
      fields[name] = slides.map((s, i) => ({
        heading: cut(s.heading, f.headingMax, `${name}[${i}].heading`),
        body: cut(s.body, f.bodyMax, `${name}[${i}].body`),
      }))
    }
  }
  fields._style = STYLES.includes(input._style) ? input._style : 'light'
  // Background images (the plan's uploads): one per image of the design, repeated if there are fewer
  const backgrounds = (Array.isArray(input._backgrounds) ? input._backgrounds : [])
    .filter((u) => typeof u === 'string' && u.length <= 1000 && /^https:\/\//i.test(u))
    .slice(0, MAX_BACKGROUNDS)
  if (backgrounds.length) fields._backgrounds = backgrounds
  return { fields, problems }
}

/** Only problems that block saving (cut text is fine) */
export const blocking = (problems) => problems.filter((p) => !p.includes('(it was cut)'))

/** How many images a design produces: carousels have a cover, the slides and a closing slide */
export function slideCount(templateId, fields) {
  return templateId === 'carousel' ? 2 + (fields?.slides?.length ?? 0) : 1
}

/* ---------- Captions and hashtags (also shared by the app and scripts/agent-db.mjs) ---------- */

/** Instagram's limit for the whole caption, hashtags included */
export const MAX_CAPTION = 2200
/** Instagram's limit on hashtags per post */
const MAX_HASHTAGS = 30

/** ["#a", "b", "c d"] → ["#a", "#b", "#cd"]: no repeats, at most 30 */
export const cleanHashtags = (tags) =>
  [
    ...new Set(
      tags.map((h) => (typeof h === 'string' ? h.replace(/^#+/, '').replace(/\s+/g, '') : '')).filter(Boolean),
    ),
  ]
    .slice(0, MAX_HASHTAGS)
    .map((h) => `#${h}`)

/** "#a, b #c" → ["#a", "#b", "#c"] */
export const parseHashtags = (s) => cleanHashtags(s.split(/[\s,]+/))

/** The caption as it will appear on Instagram: text, a blank line, then the hashtags */
export const fullCaption = (caption, hashtags) => [caption.trim(), hashtags.join(' ')].filter(Boolean).join('\n\n')

/**
 * The reverse of fullCaption: a last paragraph made only of hashtags becomes the hashtags. If they can't be
 * put back exactly (repeats, or more than 30), they stay in the caption so nothing is lost.
 */
export function splitCaption(description) {
  const full = description.trim()
  const at = full.lastIndexOf('\n\n')
  const last = at < 0 ? full : full.slice(at + 2)
  if (/^#[^\s#]+(\s+#[^\s#]+)*$/.test(last)) {
    const parts = { caption: at < 0 ? '' : full.slice(0, at).trim(), hashtags: cleanHashtags(last.split(/\s+/)) }
    if (fullCaption(parts.caption, parts.hashtags) === full) return parts
  }
  return { caption: full, hashtags: [] }
}
