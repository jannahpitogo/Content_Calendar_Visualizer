// Keep in sync with src/templates/spec.json (Edge Functions can't import files from src/).
// The agent picks one template per post.
export const TEMPLATES = {
  quote: 'A single bold quote, statement or hot take',
  tips: 'A numbered list of 3–5 tips, steps or facts',
  announcement: 'News, a launch, an event or an offer, with a call to action',
  carousel: 'A multi-slide carousel that teaches something or tells a story (people swipe)',
  before_after: 'A comparison: before/after, myth vs fact, or do vs don’t',
} as const

export type TemplateId = keyof typeof TEMPLATES
export const TEMPLATE_IDS = Object.keys(TEMPLATES) as TemplateId[]

export const templateList = () =>
  TEMPLATE_IDS.map((id) => `- ${id}: ${TEMPLATES[id]}`).join('\n')
