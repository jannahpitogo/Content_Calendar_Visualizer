// Blanks location and other embedded information in MP4, MOV, M4V and AVIF files. These files are made of
// nested "boxes" and refer to their own picture data by position, so nothing is moved or cut out: unwanted
// boxes are overwritten with zeros and renamed "free" (unused space), which players skip.

type Bytes = Uint8Array<ArrayBuffer>

interface Box {
  type: string
  start: number
  body: number // where the contents start, after the size and type
  end: number
}

const START_TYPES = ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot']

const typeAt = (b: Bytes, at: number) => String.fromCharCode(...b.subarray(at, at + 4))

export const isIsoMedia = (b: Bytes) => START_TYPES.includes(typeAt(b, 4))

/** Any other track (GoPro and phone sensor data, drone subtitles) can hold the position for every second */
const KEPT_TRACKS = ['vide', 'soun', 'auxv', 'tmcd']

/** Cleans `b` itself. Throws if the file can't be understood, so the caller can refuse it. */
export function blankIsoMetadata(b: Bytes, isVideo: boolean) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)

  function boxes(from: number, to: number): Box[] {
    const found: Box[] = []
    for (let at = from; at + 8 <= to; ) {
      const type = typeAt(b, at + 4)
      let size = view.getUint32(at)
      let header = 8
      if (size === 1) {
        size = Number(view.getBigUint64(at + 8))
        header = 16
      } else if (size === 0) size = to - at // runs to the end
      if (size < header || at + size > to) throw new Error(`Bad box at ${at}`)
      found.push({ type, start: at, body: at + header, end: at + size })
      at += size
    }
    return found
  }
  const childrenOf = (box: Box) => boxes(box.body, box.end)
  const child = (box: Box, type: string) => {
    const found = childrenOf(box).find((c) => c.type === type)
    if (!found) throw new Error(`No ${type}`)
    return found
  }

  function blank(box: Box) {
    b.set([0x66, 0x72, 0x65, 0x65], box.start + 4) // "free"
    b.fill(0, box.body, box.end)
  }

  /** Zeroes a track's data, which sits among the picture and sound data */
  function wipeSamples(media: Box) {
    const table = childrenOf(child(child(media, 'minf'), 'stbl'))
    const find = (...types: string[]) => {
      const found = table.find((t) => types.includes(t.type))
      if (!found) throw new Error(`No ${types[0]}`)
      return found
    }
    const sizes = find('stsz').body
    const fixedSize = view.getUint32(sizes + 4)
    const samples = view.getUint32(sizes + 8)
    const groups = find('stsc').body
    const groupCount = view.getUint32(groups + 4)
    const offsets = find('stco', 'co64')
    const chunks = view.getUint32(offsets.body + 4)
    let sample = 0
    let group = 0
    for (let chunk = 0; chunk < chunks && sample < samples; chunk++) {
      // Each group gives the samples per chunk from its first chunk (counted from 1) onwards
      while (group + 1 < groupCount && view.getUint32(groups + 8 + (group + 1) * 12) <= chunk + 1) group++
      const count = view.getUint32(groups + 8 + group * 12 + 4)
      const at =
        offsets.type === 'co64' ? Number(view.getBigUint64(offsets.body + 8 + chunk * 8)) : view.getUint32(offsets.body + 8 + chunk * 4)
      let length = 0
      for (let i = 0; i < count && sample < samples; i++, sample++) {
        length += fixedSize || view.getUint32(sizes + 12 + sample * 4)
      }
      b.fill(0, at, at + length)
    }
  }

  const top = boxes(0, b.length)
  const fragmented = top.some((t) => t.type === 'moof')
  const movie = top.find((t) => t.type === 'moov')
  if (isVideo && !movie) throw new Error('No moov')

  for (const box of movie ? childrenOf(movie) : []) {
    if (['udta', 'meta', 'uuid'].includes(box.type)) blank(box)
    if (box.type !== 'trak') continue
    const media = child(box, 'mdia')
    const kind = typeAt(b, child(media, 'hdlr').body + 8)
    if (KEPT_TRACKS.includes(kind) || (!isVideo && kind === 'pict')) {
      for (const part of childrenOf(box)) if (['udta', 'meta', 'uuid'].includes(part.type)) blank(part)
    } else {
      if (fragmented) throw new Error('Data track in a fragmented file')
      wipeSamples(media)
      blank(box)
    }
  }

  for (const box of top) {
    if (box.type === 'uuid' || (isVideo && box.type === 'meta')) blank(box)
    else if (box.type === 'meta') blankImageItems(box)
  }

  /** AVIF: the picture and its Exif and XMP are all "items" listed in the meta box */
  function blankImageItems(meta: Box) {
    const parts = boxes(meta.body + 4, meta.end)
    const info = parts.find((p) => p.type === 'iinf')
    const places = parts.find((p) => p.type === 'iloc')
    if (!info || !places) throw new Error('No item list')

    const unwanted = new Map<number, string>()
    for (const entry of boxes(info.body + (b[info.body] === 0 ? 6 : 8), info.end)) {
      const version = b[entry.body]
      if (entry.type !== 'infe' || version < 2) throw new Error('Unknown item entry')
      const id = version === 2 ? view.getUint16(entry.body + 4) : view.getUint32(entry.body + 4)
      const type = typeAt(b, entry.body + (version === 2 ? 8 : 10))
      if (type === 'Exif' || type === 'mime') unwanted.set(id, type)
    }

    let at = places.body
    const read = (size: number) => {
      let value = 0
      for (let i = 0; i < size; i++) value = value * 256 + view.getUint8(at++)
      return value
    }
    const version = read(1)
    at += 3
    const packed = read(2)
    const [offsetSize, lengthSize, baseSize, indexSize] = [12, 8, 4, 0].map((shift) => (packed >> shift) & 15)
    for (let left = read(version < 2 ? 2 : 4); left > 0; left--) {
      const id = read(version < 2 ? 2 : 4)
      const method = version === 0 ? 0 : read(2) & 15
      at += 2
      const base = read(baseSize)
      const extents = read(2)
      for (let i = 0; i < extents; i++) {
        if (version > 0) at += indexSize
        const offset = base + read(offsetSize)
        const length = read(lengthSize)
        const type = unwanted.get(id)
        if (!type) continue
        const data = parts.find((p) => p.type === 'idat')
        if (method > 1 || (method === 1 && !data) || !length) throw new Error('Unknown item place')
        const from = (method === 1 ? data!.body : 0) + offset
        if (from + length > b.length) throw new Error('Bad item place')
        b.fill(0, from, from + length)
        // An Exif block with no entries, as some decoders refuse one that is all zeros
        if (type === 'Exif' && i === 0 && length >= 18) b.set([0x4d, 0x4d, 0, 42, 0, 0, 0, 8], from + 4)
      }
    }
  }
}
