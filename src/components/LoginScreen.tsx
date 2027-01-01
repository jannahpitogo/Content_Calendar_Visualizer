import { useEffect, useState, type FormEvent } from 'react'
import { signInWithGoogle } from '../hooks/useSession'
import { logIn, register, requestPasswordReset } from '../lib/auth'
import { MAX_PASSWORD, MIN_PASSWORD } from '../lib/password'
import { redirectError } from '../lib/supabase'
import { AuthCard, Field, primaryButton } from './AuthCard'
import Turnstile, { TURNSTILE_KEY } from './Turnstile'

type Mode = 'login' | 'register' | 'forgot'

const TEXT: Record<Mode, { subtitle: string; submit: string }> = {
  login: { subtitle: 'Plan your Instagram posts. Sign in to see your calendar.', submit: 'Log in' },
  register: { subtitle: 'Create your account.', submit: 'Register' },
  forgot: { subtitle: 'We’ll email you a link to reset your password.', submit: 'Send reset link' },
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.5z" />
    </svg>
  )
}

export default function LoginScreen() {
  const [mode, setMode] = useState<Mode>('login')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(redirectError)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [captcha, setCaptcha] = useState('')
  const [attempt, setAttempt] = useState(0)

  // Coming back with the Back button can restore the page still showing "Redirecting…"
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setBusy(false)
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  function show(next: Mode) {
    setMode(next)
    setPassword('')
    setCaptcha('')
    setError(null)
    setNotice(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    const token = captcha || undefined
    const failure =
      mode === 'login'
        ? await logIn(username, password, token)
        : mode === 'register'
          ? await register(username, email, password, token)
          : await requestPasswordReset(email, token)
    setBusy(false)
    setCaptcha('')
    setAttempt((n) => n + 1) // a captcha token only works once
    if (failure) return setError(failure)
    if (mode === 'login') return // the session change replaces this screen
    show('login')
    // Worded so it doesn't reveal whether an email has an account
    setNotice(
      mode === 'register'
        ? 'Check your email for a confirmation link, then log in. Nothing arrived? You may already have an account.'
        : 'If that email has an account, a reset link is on its way. Open it in this browser. You can then log in with your email.',
    )
  }

  async function google() {
    setBusy(true)
    setError(null)
    const { error } = await signInWithGoogle()
    if (error) {
      setError(error.message)
      setBusy(false)
    }
  }

  const link = (to: Mode, label: string) => (
    <button type="button" onClick={() => show(to)} disabled={busy} className="font-medium underline">
      {label}
    </button>
  )

  return (
    <AuthCard subtitle={TEXT[mode].subtitle}>
      {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
      <form onSubmit={submit} className="space-y-3">
        {mode === 'login' && (
          <Field
            label="Username or email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        )}
        {mode === 'register' && (
          <Field
            label="Username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            minLength={3}
            maxLength={20}
            pattern="[A-Za-z0-9_]+"
            title="Letters, numbers and underscores"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        )}
        {mode !== 'login' && (
          <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        )}
        {mode !== 'forgot' && (
          <Field
            label={mode === 'register' ? `Password (at least ${MIN_PASSWORD} characters)` : 'Password'}
            type="password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            minLength={mode === 'register' ? MIN_PASSWORD : undefined}
            maxLength={MAX_PASSWORD}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
        {TURNSTILE_KEY && <Turnstile key={`${mode}-${attempt}`} onToken={setCaptcha} />}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button disabled={busy || Boolean(TURNSTILE_KEY && !captcha)} className={primaryButton}>
          {busy ? 'Please wait…' : TEXT[mode].submit}
        </button>
      </form>

      <div className="text-sm text-neutral-500 space-y-1">
        {mode === 'login' ? (
          <>
            <p>{link('forgot', 'Forgot password?')}</p>
            <p>No account? {link('register', 'Register')}</p>
          </>
        ) : (
          <p>{link('login', 'Back to log in')}</p>
        )}
      </div>

      <button
        onClick={google}
        disabled={busy}
        className="w-full flex items-center justify-center gap-3 border border-neutral-300 rounded-lg py-2.5 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50"
      >
        <GoogleIcon /> Continue with Google
      </button>
    </AuthCard>
  )
}
