export type TemplateId = 'quote' | 'tips' | 'announcement' | 'carousel' | 'before_after'
export type Style = 'light' | 'bold' | 'dark'

export type FieldSpec =
  | { type: 'text'; label: string; max: number; optional?: boolean }
  | { type: 'list'; label: string; min: number; max: number; itemMax: number }
  | { type: 'slides'; label: string; min: number; max: number; headingMax: number; bodyMax: number }

export interface TemplateSpec {
  name: string
  description: string
  fields: Record<string, FieldSpec>
}

export type Slide = { heading: string; body: string }
export type TemplateFields = Record<string, string | string[] | Slide[]> & { _style?: Style }

export const SPEC: Record<TemplateId, TemplateSpec>
export const TEMPLATE_IDS: TemplateId[]
export const STYLES: Style[]
export function cleanFields(templateId: string, raw: unknown): { fields: TemplateFields | null; problems: string[] }
export function blocking(problems: string[]): string[]
export function slideCount(templateId: string, fields: TemplateFields | null | undefined): number

export const MAX_CAPTION: number
export const MAX_HASHTAGS: number
export function cleanHashtags(tags: unknown[]): string[]
export function parseHashtags(s: string): string[]
export function fullCaption(caption: string, hashtags: string[]): string
