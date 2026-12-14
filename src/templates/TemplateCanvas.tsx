import type { CSSProperties, ReactNode } from 'react'
import type { BrandKit } from '../lib/types'
import { slideCount, type Slide, type Style, type TemplateFields } from './fields.mjs'

/** Instagram portrait post size. Rendered images are exactly this many pixels. */
export const WIDTH = 1080
export const HEIGHT = 1350

interface Palette {
  bg: string
  text: string
  heading: string
  accent: string
  cta: string
  ctaText: string
  card: string
}

function palette(kit: BrandKit, style: Style): Palette {
  const c = kit.colors
  if (style === 'bold') {
    return { bg: c.primary, text: c.background, heading: c.background, accent: c.accent, cta: c.background, ctaText: c.primary, card: 'rgba(255,255,255,0.12)' }
  }
  if (style === 'dark') {
    return { bg: c.text, text: c.background, heading: c.background, accent: c.accent, cta: c.primary, ctaText: c.background, card: 'rgba(255,255,255,0.08)' }
  }
  return { bg: c.background, text: c.text, heading: c.primary, accent: c.accent, cta: c.secondary, ctaText: c.background, card: 'rgba(0,0,0,0.04)' }
}

/** Smaller type for longer text, so it never overflows the frame */
function fit(text: string, sizes: [number, number][], fallback: number) {
  for (const [maxLength, size] of sizes) if (text.length <= maxLength) return size
  return fallback
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]).map(str) : [])
const slides = (v: unknown) => (Array.isArray(v) ? (v as Slide[]) : [])

interface Props {
  templateId: string
  fields: TemplateFields
  kit: BrandKit
  /** Carousels: 0 is the cover, then each slide, then the closing slide */
  slide?: number
}

/** One design at full size (1080×1350). Wrap it in TemplatePreview to show it smaller. */
export default function TemplateCanvas({ templateId, fields, kit, slide = 0 }: Props) {
  const p = palette(kit, fields._style ?? 'light')
  const headingFont = `"${kit.heading_font}", system-ui, sans-serif`
  const bodyFont = `"${kit.body_font}", system-ui, sans-serif`
  const total = slideCount(templateId, fields)

  const root: CSSProperties = {
    width: WIDTH,
    height: HEIGHT,
    background: p.bg,
    color: p.text,
    fontFamily: bodyFont,
    padding: 96,
    display: 'flex',
    flexDirection: 'column',
    boxSizing: 'border-box',
    position: 'relative',
    overflow: 'hidden',
    lineHeight: 1.25,
  }
  const heading = (size: number, extra: CSSProperties = {}): CSSProperties => ({
    fontFamily: headingFont,
    fontWeight: 700,
    fontSize: size,
    lineHeight: 1.1,
    color: p.heading,
    margin: 0,
    letterSpacing: kit.heading_font === 'Bebas Neue' ? 1 : -1,
    ...extra,
  })

  // Uploaded backgrounds: slide N uses image N, repeating when there are fewer images than slides
  const backgrounds = Array.isArray(fields._backgrounds) ? fields._backgrounds : []
  const background = backgrounds.length ? backgrounds[slide % backgrounds.length] : null

  const header = (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 72 }}>
      {kit.logo_url ? (
        <img src={kit.logo_url} crossOrigin="anonymous" alt="" style={{ height: 72, maxWidth: 360, objectFit: 'contain' }} />
      ) : (
        <span style={{ fontSize: 30, fontWeight: 700, opacity: 0.75 }}>{kit.name}</span>
      )}
      {total > 1 ? (
        <span style={{ fontSize: 28, fontWeight: 700, opacity: 0.6 }}>
          {slide + 1}/{total}
        </span>
      ) : (
        <span style={{ width: 96, height: 14, borderRadius: 7, background: p.accent }} />
      )}
    </div>
  )

  let body: ReactNode = null

  if (templateId === 'quote') {
    const quote = str(fields.quote)
    body = (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 40 }}>
        <span style={{ fontFamily: headingFont, fontSize: 220, lineHeight: 0.6, color: p.accent, height: 110 }}>“</span>
        <p style={heading(fit(quote, [[60, 96], [100, 80], [130, 68]], 60))}>{quote}</p>
        {str(fields.attribution) && <p style={{ fontSize: 36, margin: 0, opacity: 0.8 }}>— {str(fields.attribution)}</p>}
      </div>
    )
  } else if (templateId === 'tips') {
    const tips = list(fields.tips)
    const size = tips.length > 4 ? 36 : 40
    body = (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 56 }}>
        <p style={heading(fit(str(fields.title), [[30, 84], [50, 72]], 62))}>{str(fields.title)}</p>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 32 }}>
          {tips.map((tip, i) => (
            <li key={i} style={{ display: 'flex', gap: 28, alignItems: 'flex-start' }}>
              <span
                style={{
                  flexShrink: 0,
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  background: p.accent,
                  color: p.bg,
                  fontSize: 32,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {i + 1}
              </span>
              <span style={{ fontSize: size, paddingTop: 8 }}>{tip}</span>
            </li>
          ))}
        </ol>
      </div>
    )
  } else if (templateId === 'announcement') {
    const headline = str(fields.headline)
    body = (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', gap: 44 }}>
        {str(fields.eyebrow) && (
          <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: 4, textTransform: 'uppercase', background: p.accent, color: p.bg, padding: '14px 28px', borderRadius: 999 }}>
            {str(fields.eyebrow)}
          </span>
        )}
        <p style={heading(fit(headline, [[20, 140], [35, 116], [50, 96]], 84))}>{headline}</p>
        <p style={{ fontSize: 42, margin: 0, opacity: 0.85 }}>{str(fields.details)}</p>
        <span style={{ marginTop: 16, fontSize: 36, fontWeight: 700, background: p.cta, color: p.ctaText, padding: '24px 44px', borderRadius: 999 }}>
          {str(fields.cta)}
        </span>
      </div>
    )
  } else if (templateId === 'carousel') {
    const all = slides(fields.slides)
    if (slide === 0) {
      body = (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 40 }}>
          <span style={{ width: 120, height: 14, borderRadius: 7, background: p.accent }} />
          <p style={heading(fit(str(fields.cover_title), [[25, 120], [45, 100]], 84))}>{str(fields.cover_title)}</p>
          <p style={{ fontSize: 44, margin: 0, opacity: 0.85 }}>{str(fields.cover_subtitle)}</p>
          <p style={{ fontSize: 32, margin: 0, fontWeight: 700, color: p.accent }}>Swipe →</p>
        </div>
      )
    } else if (slide <= all.length) {
      const s = all[slide - 1]
      body = (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 40 }}>
          <span style={{ fontFamily: headingFont, fontSize: 120, fontWeight: 700, lineHeight: 1, color: p.accent }}>{String(slide).padStart(2, '0')}</span>
          <p style={heading(fit(s?.heading ?? '', [[25, 84], [40, 72]], 64))}>{s?.heading}</p>
          <p style={{ fontSize: fit(s?.body ?? '', [[90, 46], [130, 42]], 38), margin: 0, opacity: 0.9 }}>{s?.body}</p>
        </div>
      )
    } else {
      body = (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 48 }}>
          <p style={heading(fit(str(fields.cta), [[40, 88], [70, 72]], 64))}>{str(fields.cta)}</p>
          <span style={{ alignSelf: 'flex-start', fontSize: 34, fontWeight: 700, background: p.cta, color: p.ctaText, padding: '22px 40px', borderRadius: 999 }}>
            {kit.name || 'Get in touch'}
          </span>
        </div>
      )
    }
  } else if (templateId === 'before_after') {
    const column = (label: string, points: string[], highlight: boolean) => (
      <div style={{ flex: 1, background: highlight ? p.accent : p.card, color: highlight ? p.bg : p.text, borderRadius: 32, padding: 44, display: 'flex', flexDirection: 'column', gap: 28 }}>
        <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: 3, textTransform: 'uppercase' }}>{label}</span>
        {points.map((pt, i) => (
          <span key={i} style={{ fontSize: 34 }}>
            {pt}
          </span>
        ))}
      </div>
    )
    body = (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 56 }}>
        <p style={heading(fit(str(fields.title), [[30, 84], [45, 72]], 62))}>{str(fields.title)}</p>
        <div style={{ display: 'flex', gap: 28 }}>
          {column(str(fields.left_label), list(fields.left_points), false)}
          {column(str(fields.right_label), list(fields.right_points), true)}
        </div>
      </div>
    )
  }

  return (
    <div style={root}>
      {background && (
        <>
          <img
            src={background}
            crossOrigin="anonymous"
            alt=""
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
          {/* A wash of the design's own color keeps the text readable on any photo */}
          <div style={{ position: 'absolute', inset: 0, background: p.bg, opacity: 0.72 }} />
        </>
      )}
      {header}
      <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column' }}>{body}</div>
    </div>
  )
}
