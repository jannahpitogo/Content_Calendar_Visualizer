/** The text of an error. Supabase returns database errors as plain objects, not `Error`s. */
export function errorMessage(e: unknown): string {
  if (typeof e === 'object' && e && 'message' in e && typeof e.message === 'string') return e.message
  return String(e)
}
