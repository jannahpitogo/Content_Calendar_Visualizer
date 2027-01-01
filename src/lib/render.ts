import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { toBlob } from 'html-to-image'
import { slideCount, type TemplateFields } from '../templates/fields.mjs'
import TemplateCanvas, { HEIGHT, WIDTH } from '../templates/TemplateCanvas'
import { loadFonts } from './fonts'
import type { BrandKit } from './types'

/** Waits for the logo and background. Stops if one can't be loaded, so a post is never saved without it. */
async function imagesLoaded(node: HTMLElement) {
  try {
    await Promise.all([...node.querySelectorAll('img')].map((img) => img.decode()))
  } catch {
    throw new Error('The logo or a background image couldn’t be loaded, so the post wasn’t approved. Check your connection and try again.')
  }
}

/**
 * Draws each image of a design (one, or every carousel slide) at 1080×1350 and returns JPEGs.
 * The design is rendered off screen with the same component the preview uses.
 */
export async function renderDesign(templateId: string, fields: TemplateFields, kit: BrandKit): Promise<Blob[]> {
  await loadFonts(kit.heading_font, kit.body_font)
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-${WIDTH * 2}px;top:0;width:${WIDTH}px;height:${HEIGHT}px;pointer-events:none`
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    const images: Blob[] = []
    for (let slide = 0; slide < slideCount(templateId, fields); slide++) {
      flushSync(() => root.render(createElement(TemplateCanvas, { templateId, fields, kit, slide })))
      const node = host.firstElementChild as HTMLElement
      await imagesLoaded(node)
      const blob = await toBlob(node, {
        width: WIDTH,
        height: HEIGHT,
        pixelRatio: 1,
        type: 'image/jpeg',
        quality: 0.92,
        backgroundColor: kit.colors.background,
      })
      if (!blob) throw new Error('Couldn’t draw the design. Try again.')
      images.push(blob)
    }
    return images
  } finally {
    root.unmount()
    host.remove()
  }
}
