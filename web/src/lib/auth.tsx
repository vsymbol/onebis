import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { DESK_SESSION_PATH } from '../../../src/http.ts'
import { copyOf } from './copy/index.ts'
import { useLocale } from './locale.tsx'

async function exchange(token: string): Promise<boolean> {
  const response = await fetch(DESK_SESSION_PATH, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  })
  return response.ok
}

function launchToken(): string {
  const raw = window.location.hash.startsWith('#access_token=')
    ? window.location.hash.slice('#access_token='.length)
    : ''
  if (raw) history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
  try {
    return decodeURIComponent(raw)
  } catch {
    return ''
  }
}

type AuthError = 'invalid' | 'unavailable'

export function DeskAuthGate({ children }: { children: ReactNode }) {
  const { locale } = useLocale()
  const copy = copyOf(locale).auth
  const [authenticated, setAuthenticated] = useState(false)
  const [checking, setChecking] = useState(true)
  const [pending, setPending] = useState(false)
  const [token, setToken] = useState('')
  const [error, setError] = useState<AuthError | null>(null)
  const launch = useRef<Promise<boolean> | null>(null)

  useEffect(() => {
    let active = true
    launch.current ??= (async () => {
      const initial = launchToken()
      if (initial && await exchange(initial)) return true
      return (await fetch(DESK_SESSION_PATH)).ok
    })()
    void launch.current.then((ok) => {
      if (!active) return
      setAuthenticated(ok)
    }).catch(() => {
      if (active) setError('unavailable')
    }).finally(() => {
      if (active) setChecking(false)
    })
    return () => { active = false }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = token.trim()
    if (!value || pending) return
    setPending(true)
    setError(null)
    try {
      if (await exchange(value)) {
        setAuthenticated(true)
        return
      }
      setError('invalid')
    } catch {
      setError('unavailable')
    } finally {
      setPending(false)
    }
  }

  if (checking) return null
  if (!authenticated) {
    const message = error === 'unavailable' ? copy.unavailable : error === 'invalid' ? copy.failed : null
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-5 p-6">
        <h1 className="m-0 text-2xl font-semibold text-ink">{copy.title}</h1>
        <p className="m-0 text-sm leading-6 text-muted">{copy.body}</p>
        <form className="flex flex-col gap-3" onSubmit={submit}>
          <label className="text-sm font-medium text-ink" htmlFor="desk-access-token">{copy.tokenLabel}</label>
          <input
            id="desk-access-token"
            type="password"
            autoComplete="current-password"
            autoFocus
            spellCheck={false}
            value={token}
            onChange={(event) => setToken(event.target.value)}
            className="rounded-md border border-line bg-card px-3 py-2 text-sm text-ink"
          />
          {message ? <p className="m-0 text-sm text-danger" role="alert">{message}</p> : null}
          <button
            type="submit"
            disabled={!token.trim() || pending}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-40"
          >
            {copy.submit}
          </button>
        </form>
      </main>
    )
  }
  return children
}
