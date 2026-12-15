const originalFetch = globalThis.fetch

export const fetchWithoutDeskAuth = originalFetch

export function isDeskDataUrl(input: RequestInfo | URL): boolean {
  const raw = input instanceof Request ? input.url : input instanceof URL ? input.href : input
  try {
    const url = new URL(raw, 'http://127.0.0.1')
    return ['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname !== '/api/auth/session' && (
      (url.pathname === '/api' || url.pathname.startsWith('/api/')) ||
      url.pathname.startsWith('/media/') ||
      url.pathname.startsWith('/platform-assets/') ||
      url.pathname.startsWith('/note-images/') ||
      url.pathname.startsWith('/wechat-article-images/') ||
      url.pathname.startsWith('/douyin-film-stills/')
    )
  } catch {
    return false
  }
}

export function installDeskFetch(token: string): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!isDeskDataUrl(input)) return originalFetch(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    if (!headers.has('authorization') && !headers.has('cookie')) {
      headers.set('authorization', `Bearer ${token}`)
    }
    return originalFetch(input, { ...init, headers })
  }) as typeof fetch
}
