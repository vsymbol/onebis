import type { BrowserContextOptions } from '@playwright/test'
import { DESK_AUTH_COOKIE } from '../../src/http.ts'
import { isDeskDataUrl } from '../deskFetch.ts'

export const e2eDeskToken = 'onebis-e2e-desk-token'

export function deskStorageState(): NonNullable<BrowserContextOptions['storageState']> {
  return {
    cookies: [{
      name: DESK_AUTH_COOKIE,
      value: e2eDeskToken,
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Strict',
      expires: -1,
    }],
    origins: [],
  }
}

export async function deskFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  if (!isDeskDataUrl(input)) return fetch(input, init)
  const headers = new Headers(init.headers)
  if (!headers.has('authorization')) headers.set('authorization', `Bearer ${e2eDeskToken}`)
  return fetch(input, { ...init, headers })
}
