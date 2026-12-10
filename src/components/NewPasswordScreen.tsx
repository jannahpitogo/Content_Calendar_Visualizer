import { useState, type FormEvent } from 'react'
import { signOut } from '../hooks/useSession'
import { setNewPassword } from '../lib/auth'
import { MAX_PASSWORD, MIN_PASSWORD } from '../lib/password'
import { AuthCard, Field, primaryButton } from './AuthCard'

export default function NewPasswordScreen({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const failure = await setNewPassword(password)
    setBusy(false)
    if (failure) setError(failure)
    else onDone()
  }

  return (
    <AuthCard subtitle="Choose a new password.">
      <form onSubmit={submit} className="space-y-3">
        <Field
          label={`New password (at least ${MIN_PASSWORD} characters)`}
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          maxLength={MAX_PASSWORD}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} className={primaryButton}>
          {busy ? 'Saving…' : 'Save password'}
        </button>
      </form>
      <button onClick={() => signOut()} className="text-sm text-neutral-500 underline">
        Cancel and sign out
      </button>
    </AuthCard>
  )
}
