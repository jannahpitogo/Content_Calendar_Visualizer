import { useEffect } from 'react'

/** One entry per form on screen that has unsaved changes */
const unsaved = new Set<object>()

/** Call before leaving a screen: asks first if something on it isn't saved. */
export const mayLeave = () => unsaved.size === 0 || confirm('Discard your unsaved changes?')

/** Marks the calling form as unsaved while `dirty`, and warns before the page is closed or reloaded. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const entry = {}
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    unsaved.add(entry)
    window.addEventListener('beforeunload', warn)
    return () => {
      unsaved.delete(entry)
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])
}
