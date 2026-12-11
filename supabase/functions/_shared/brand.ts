import { AgentError } from './claude.ts'
import { admin } from './supabase.ts'

interface BrandKit {
  name: string
  niche: string
  audience: string
  voice: string
  dos: string[]
  donts: string[]
  default_hashtags: string[]
  time_zone: string
}

export async function loadBrandKit(userId: string): Promise<BrandKit> {
  const { data, error } = await admin
    .from('brand_kits')
    .select('name, niche, audience, voice, dos, donts, default_hashtags, time_zone')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data?.niche.trim()) throw new AgentError('Fill in your niche in the Brand tab first.')
  return data as BrandKit
}

const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join('\n') : '(none)')

/** The brand kit as a prompt section. */
export function brandBrief(kit: BrandKit) {
  return `<brand>
Name: ${kit.name || '(not set)'}
Niche: ${kit.niche}
Audience: ${kit.audience || '(not set)'}
Tone of voice: ${kit.voice || '(not set)'}
Do:
${list(kit.dos)}
Don't:
${list(kit.donts)}
Time zone: ${kit.time_zone}
</brand>`
}

/** Today's date in the brand's time zone, e.g. "Friday, 11 December 2026". */
export function today(timeZone: string) {
  try {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone }).format(new Date())
  } catch {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date())
  }
}
