export const MIN_PASSWORD = 12
export const MAX_PASSWORD = 72 // the password hash ignores anything longer

/** Asks Have I Been Pwned about breached passwords. Only 5 characters of the password's hash are sent. */
async function isBreached(password: string) {
  try {
    const bytes = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password))
    const hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return false
    const suffix = hash.slice(5)
    // Padding lines have a count of 0
    return (await res.text()).split('\n').some((line) => {
      const [found, count] = line.split(':')
      return found === suffix && Number(count) > 0
    })
  } catch {
    return false // don't block sign-up when the service can't be reached
  }
}

/** Returns what's wrong with a new password, or null if it's acceptable. */
export async function checkNewPassword(password: string, username = ''): Promise<string | null> {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`
  if (new TextEncoder().encode(password).length > MAX_PASSWORD) return 'That password is too long.'
  if (username && password.toLowerCase().includes(username.toLowerCase())) {
    return 'Don’t include your username in the password.'
  }
  if (await isBreached(password)) return 'This password has appeared in a data breach. Choose a different one.'
  return null
}
