import { stripMetadata } from './metadata'
import { extensionFor, removeFiles, store, wasRefused } from './posts'
import { supabase } from './supabase'
import type { BrandColors, BrandKit } from './types'

export const DEFAULT_COLORS: BrandColors = {
  primary: '#5e9bd9',
  secondary: '#121310',
  accent: '#e8eef6',
  background: '#ffffff',
  text: '#121310',
}

/** Fonts the templates can use. They are loaded when the templates are built. */
export const FONTS = [
  'Inter',
  'Poppins',
  'Montserrat',
  'Space Grotesk',
  'DM Sans',
  'Playfair Display',
  'DM Serif Display',
  'Lora',
  'Bebas Neue',
] as const

const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

export function emptyBrandKit(): BrandKit {
  return {
    name: '',
    niche: '',
    audience: '',
    voice: '',
    dos: [],
    donts: [],
    colors: { ...DEFAULT_COLORS },
    heading_font: 'Inter',
    body_font: 'Inter',
    logo_url: null,
    logo_path: null,
    default_hashtags: [],
    default_post_time: '18:00',
    time_zone: browserTimeZone(),
  }
}

const COLUMNS =
  'name, niche, audience, voice, dos, donts, colors, heading_font, body_font, logo_url, logo_path, default_hashtags, default_post_time, time_zone'

/** Older rows or hand edits may miss a color; the database returns times as HH:MM:SS */
const normalize = (kit: BrandKit): BrandKit => ({
  ...kit,
  colors: { ...DEFAULT_COLORS, ...kit.colors },
  default_post_time: kit.default_post_time.slice(0, 5),
})

/** The signed-in user's brand kit, or null if they haven't saved one yet. */
export async function getBrandKit(): Promise<BrandKit | null> {
  const { data, error } = await supabase.from('brand_kits').select(COLUMNS).maybeSingle()
  if (error) throw error
  return data ? normalize(data as BrandKit) : null
}

/**
 * Saves the brand kit, uploading a new logo first if one is given. The old logo file is removed
 * only after the save succeeds, so a failed save never leaves the kit pointing at a missing file.
 */
export async function saveBrandKit(kit: BrandKit, logo?: File | null, removeLogo = false): Promise<BrandKit> {
  const { data: auth } = await supabase.auth.getSession()
  const userId = auth.session?.user.id
  if (!userId) throw new Error('You are signed out. Sign in again to save.')

  let next = { ...kit }
  const oldPath = kit.logo_path
  let uploaded: string | null = null
  if (logo) {
    const ext = logo.type.startsWith('image/') ? extensionFor(logo.type) : undefined
    if (!ext) throw new Error('Use a JPEG, PNG, WebP, GIF or AVIF image for the logo.')
    if (logo.size > 5 * 1024 * 1024) throw new Error('The logo is larger than 5 MB.')
    const path = `${userId}/brand/logo-${crypto.randomUUID()}.${ext}`
    // PNG logos keep their transparency; stripMetadata leaves the pixels alone
    const url = await store(path, await stripMetadata(logo), logo.type)
    uploaded = path
    next = { ...next, logo_url: url, logo_path: path }
  } else if (removeLogo) {
    next = { ...next, logo_url: null, logo_path: null }
  }

  const { data, error, status } = await supabase
    .from('brand_kits')
    .upsert({ user_id: userId, ...next, updated_at: new Date().toISOString() })
    .select(COLUMNS)
    .single()
  if (error) {
    // Only when the database refused it: otherwise the kit may be saved and point at the new logo
    if (uploaded && wasRefused(status)) await removeFiles(uploaded)
    throw error
  }
  if ((uploaded || removeLogo) && oldPath && oldPath !== next.logo_path) await removeFiles(oldPath)
  return normalize(data as BrandKit)
}
