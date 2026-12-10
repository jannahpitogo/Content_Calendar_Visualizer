import { useEffect, useRef } from 'react'

export const TURNSTILE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

interface TurnstileApi {
  render: (el: HTMLElement, options: Record<string, unknown>) => string
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

/** Cloudflare's "are you human" check. Change the `key` to get a fresh token: each works once. */
export default function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let id: string | undefined
    let cancelled = false
    const show = () => {
      if (cancelled || !box.current || !window.turnstile) return
      id = window.turnstile.render(box.current, {
        sitekey: TURNSTILE_KEY,
        callback: onToken,
        'expired-callback': () => onToken(''),
      })
    }
    let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`)
    if (window.turnstile) show()
    else {
      if (!script) {
        script = document.createElement('script')
        script.src = SCRIPT
        document.head.append(script)
      }
      script.addEventListener('load', show)
    }
    return () => {
      cancelled = true
      script?.removeEventListener('load', show)
      if (id) window.turnstile?.remove(id)
    }
  }, [onToken])

  return <div ref={box} className="flex justify-center" />
}
