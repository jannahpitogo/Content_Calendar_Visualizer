// Removes location, camera details and other embedded information from images and videos, without
// re-compressing them. Only the rotation is kept, so photos still display the right way up.

import { blankIsoMetadata, isIsoMedia } from './isoMetadata'

type Bytes = Uint8Array<ArrayBuffer>

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
const textAt = (b: Bytes, at: number, length: number) => String.fromCharCode(...b.subarray(at, at + length))

/** Reads the rotation (1–8) from an Exif block; 1 means none. */
function orientationOf(tiff: Bytes) {
  try {
    const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength)
    const little = view.getUint16(0) === 0x4949
    const start = view.getUint32(4, little)
    const count = view.getUint16(start, little)
    for (let i = 0; i < count; i++) {
      const entry = start + 2 + i * 12
      if (view.getUint16(entry, little) !== 0x0112) continue
      const value = view.getUint16(entry + 8, little)
      return value >= 1 && value <= 8 ? value : 1
    }
  } catch {
    // Damaged Exif: treat as not rotated
  }
  return 1
}

/** An Exif block that holds the rotation and nothing else. */
const rotationOnly = (value: number) =>
  new Uint8Array([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, 0, 0, 0, 0])

function jpeg(b: Bytes): Bytes[] | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  const parts: Bytes[] = [b.subarray(0, 2)]
  let rotation = 1
  let i = 2
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xff) {
      i++ // padding
      continue
    }
    if (marker === 0xd9) {
      parts.push(b.subarray(i, i + 2))
      break // anything after the end, such as a motion photo's video, is dropped
    }
    let end = i + 2 + ((b[i + 2] << 8) | b[i + 3])
    if (end < i + 4 || end > b.length) return null
    if (marker === 0xda) {
      // Compressed picture data follows, up to the next marker
      while (end < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && (b[end + 1] < 0xd0 || b[end + 1] > 0xd7))) end++
    }
    if (marker === 0xe1) {
      // Exif or XMP
      if (textAt(b, i + 4, 6) === 'Exif\0\0') rotation = orientationOf(b.subarray(i + 10, end))
    } else if (
      marker !== 0xed && // IPTC
      marker !== 0xfe && // comment
      !(marker === 0xe2 && textAt(b, i + 4, 4) === 'MPF\0') // index of the pictures dropped above
    ) {
      parts.push(b.subarray(i, end)) // includes the colour profile
    }
    i = end
  }
  if (rotation > 1) {
    const exif = new Uint8Array([0xff, 0xe1, 0, 34, ...ascii('Exif\0\0'), ...rotationOnly(rotation)])
    parts.splice(parts[1]?.[1] === 0xe0 ? 2 : 1, 0, exif) // a JFIF header has to stay first
  }
  return parts
}

function crc32(bytes: Bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Bytes) {
  const chunk = new Uint8Array(12 + data.length)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, data.length)
  chunk.set(ascii(type), 4)
  chunk.set(data, 8)
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)))
  return chunk
}

function png(b: Bytes): Bytes[] | null {
  if (textAt(b, 0, 8) !== '\x89PNG\r\n\x1a\n') return null
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const parts: Bytes[] = [b.subarray(0, 8)]
  for (let i = 8; i < b.length; ) {
    const end = i + 12 + view.getUint32(i)
    if (end > b.length) return null
    const type = textAt(b, i + 4, 4)
    if (type === 'eXIf') {
      const rotation = orientationOf(b.subarray(i + 8, end - 4))
      if (rotation > 1) parts.push(pngChunk('eXIf', rotationOnly(rotation)))
    } else if (!['tEXt', 'zTXt', 'iTXt', 'tIME'].includes(type)) {
      parts.push(b.subarray(i, end))
    }
    if (type === 'IEND') break
    i = end
  }
  return parts
}

function webpChunk(type: string, data: Bytes) {
  const chunk = new Uint8Array(8 + data.length + (data.length % 2))
  chunk.set(ascii(type))
  new DataView(chunk.buffer).setUint32(4, data.length, true)
  chunk.set(data, 8)
  return chunk
}

function webp(b: Bytes): Bytes[] | null {
  if (textAt(b, 0, 4) !== 'RIFF' || textAt(b, 8, 4) !== 'WEBP') return null
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const chunks: Bytes[] = []
  let header: Bytes | undefined // the VP8X chunk, whose flags say what else is in the file
  let rotation = 1
  for (let i = 12; i + 8 <= b.length; ) {
    const size = view.getUint32(i + 4, true)
    if (i + 8 + size > b.length) return null
    const end = i + 8 + size + (size % 2)
    const type = textAt(b, i, 4)
    if (type === 'EXIF') {
      const data = b.subarray(i + 8, i + 8 + size)
      rotation = orientationOf(textAt(data, 0, 6) === 'Exif\0\0' ? data.subarray(6) : data)
      if (rotation > 1) chunks.push(webpChunk('EXIF', rotationOnly(rotation)))
    } else if (type !== 'XMP ') {
      const chunk = b.slice(i, end)
      if (type === 'VP8X') header = chunk
      chunks.push(chunk)
    }
    i = end
  }
  if (header) header[8] = (header[8] & ~0x0c) | (rotation > 1 ? 0x08 : 0)
  const start = b.slice(0, 12)
  const length = chunks.reduce((total, c) => total + c.length, 4)
  new DataView(start.buffer).setUint32(4, length, true)
  return [start, ...chunks]
}

/** Application blocks that hold the looping and colour settings rather than information about the file */
const GIF_KEPT = ['NETSCAPE2.0', 'ANIMEXTS1.0', 'ICCRGBG1012']

function gif(b: Bytes): Bytes[] | null {
  const colours = (flags: number) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0)
  let i = 13 + colours(b[10])
  const parts: Bytes[] = [b.subarray(0, i)]
  while (i < b.length) {
    const start = i
    const kind = b[i]
    if (kind === 0x3b) return [...parts, b.subarray(i, i + 1)]
    if (kind === 0x2c) i += 11 + colours(b[i + 9]) // a frame
    else if (kind === 0x21) i += 2
    else return null
    while (b[i]) i += b[i] + 1 // its data, in blocks that start with their length; 0 ends it
    if (i >= b.length) return null
    i++
    const label = b[start + 1]
    const drop = kind === 0x21 && (label === 0xfe || (label === 0xff && !GIF_KEPT.includes(textAt(b, start + 3, 11))))
    if (!drop) parts.push(b.subarray(start, i))
  }
  return null
}

/** Picks the cleaner from the file's contents: its name and type can be wrong. */
function cleanerFor(b: Bytes) {
  if (b[0] === 0xff && b[1] === 0xd8) return jpeg
  if (textAt(b, 0, 4) === '\x89PNG') return png
  if (textAt(b, 0, 4) === 'RIFF' && textAt(b, 8, 4) === 'WEBP') return webp
  if (textAt(b, 0, 4) === 'GIF8') return gif
  return null
}

/** Draws the image again, which keeps only the pixels. Null if the browser can't open it. */
async function redraw(file: Blob): Promise<Blob | null> {
  try {
    const image = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    image.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.92))
    return blob?.type === file.type ? blob : null // browsers fall back to PNG for types they can't write
  } catch {
    return null
  }
}

/**
 * Returns a copy without metadata. An image that can't be cleaned directly is drawn again, and if that
 * fails too (or it's a video) this throws, so a location is never uploaded unnoticed. Only WebM videos are
 * returned unchanged: phones and cameras don't record them.
 */
export async function stripMetadata(file: Blob): Promise<Blob> {
  const isVideo = file.type.startsWith('video/')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (isVideo && textAt(bytes, 0, 4) === '\x1a\x45\xdf\xa3') return file
  let parts: Bytes[] | null = null
  try {
    if (isIsoMedia(bytes)) {
      blankIsoMetadata(bytes, isVideo)
      parts = [bytes]
    } else if (!isVideo) parts = cleanerFor(bytes)?.(bytes) ?? null
  } catch (e) {
    console.warn('Couldn’t remove the metadata directly', e)
  }
  if (parts) return new Blob(parts, { type: file.type })
  if (isVideo) throw new Error('This video’s location details can’t be removed. Export it again as an MP4 and try again.')
  const redrawn = await redraw(file)
  if (!redrawn) throw new Error('This image looks damaged, so its location details can’t be removed. Save it as a new JPEG or PNG and try again.')
  return redrawn
}
