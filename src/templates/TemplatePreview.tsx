import { useEffect, useRef, useState } from 'react'
import type { BrandKit } from '../lib/types'
import type { TemplateFields } from './fields.mjs'
import TemplateCanvas, { HEIGHT, WIDTH } from './TemplateCanvas'

interface Props {
  templateId: string
  fields: TemplateFields
  kit: BrandKit
  slide?: number
}

/** A design scaled down to fit its container's width. What you see is what gets rendered. */
export default function TemplatePreview(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const scale = width / WIDTH
  return (
    <div ref={box} className="w-full overflow-hidden rounded-lg border border-neutral-200" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
      {width > 0 && (
        <div style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <TemplateCanvas {...props} />
        </div>
      )}
    </div>
  )
}
