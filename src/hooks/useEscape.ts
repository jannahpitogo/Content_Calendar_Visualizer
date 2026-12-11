import { useEffect, useRef } from 'react'

/** Calls the latest `onEscape` when Escape is pressed. The listener is added once, not on every render. */
export function useEscape(onEscape: () => void) {
  const handler = useRef(onEscape)
  useEffect(() => {
    handler.current = onEscape
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && handler.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
