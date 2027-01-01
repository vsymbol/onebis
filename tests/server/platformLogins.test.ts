import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const store = vi.hoisted(() => ({ token: null as string | null }))

vi.mock('@napi-rs/keyring', () => ({
  Entry: class {
    getPassword() {
      return store.token
    }
    setPassword(value: string) {
      store.token = value
    }
    deletePassword() {
      store.token = null
      return true
    }
  },
}))

const { handleDeskApi } = await import('../../src/server/api.ts')

type ResponseBody = { connected?: boolean; url?: string; error?: string }

async function api(pathname: string, req: { method?: string; body?: string } = {}) {
  const response = await handleDeskApi(new URL(pathname, 'http://127.0.0.1'), req)
  return { status: response?.status, body: JSON.parse(response?.body ?? '{}') as ResponseBody }
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
}

beforeEach(() => {
  store.token = null
})

afterEach(() => {
  vi.unstubAllGlobals()
})

test('平台登录状态来自钥匙串，退出后回到未登录', async () => {
  expect(await api('/api/platform-logins/sspai')).toMatchObject({ status: 200, body: { connected: false } })
  store.token = 'saved-token'
  expect(await api('/api/platform-logins/sspai')).toMatchObject({ status: 200, body: { connected: true } })
  expect(await api('/api/platform-logins/sspai', { method: 'DELETE' })).toMatchObject({
    status: 200,
    body: { connected: false },
  })
  expect(store.token).toBeNull()
})

test('登录前先验证令牌，无效令牌不会覆盖已保存的凭证', async () => {
  store.token = 'old-token'
  const fetchMock = vi.fn(async () => jsonResponse({ error: 3004, msg: '请登录' })) as unknown as typeof fetch
  vi.stubGlobal('fetch', fetchMock)
  const rejected = await api('/api/platform-logins/sspai', {
    method: 'PUT',
    body: JSON.stringify({ token: 'Bearer bad-token' }),
  })
  expect(rejected.status).toBe(401)
  expect(rejected.body.error).toContain('登录令牌')
  expect(store.token).toBe('old-token')
  const headers = new Headers((fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1]?.headers as HeadersInit)
  expect(headers.get('authorization')).toBe('Bearer bad-token')
})

test('有效令牌保存到钥匙串，之后可用它上传配图', async () => {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.includes('/attachment/upload/token/get')) {
      return jsonResponse({ error: 0, data: { token: 'ticket', key: 'articles/one.jpg' } })
    }
    return jsonResponse({ key: 'articles/one.jpg' })
  }) as typeof fetch
  vi.stubGlobal('fetch', fetchMock)

  expect(await api('/api/platform-logins/sspai', {
    method: 'PUT',
    body: JSON.stringify({ token: 'good-token' }),
  })).toMatchObject({ status: 200, body: { connected: true } })
  expect(store.token).toBe('good-token')

  expect(await api('/api/platform-logins/sspai/images', {
    method: 'POST',
    body: JSON.stringify({ filename: '01-routes.jpg', contentType: 'image/jpeg', dataBase64: 'AQIDBA==' }),
  })).toMatchObject({ status: 200, body: { url: 'https://cdnfile.sspai.com/articles/one.jpg' } })
  expect(calls).toHaveLength(3)
  expect(new Headers(calls[1].init?.headers).get('authorization')).toBe('Bearer good-token')
})

test('未登录时上传配图会被拒绝，非法请求体返回统一错误', async () => {
  expect(await api('/api/platform-logins/sspai/images', {
    method: 'POST',
    body: JSON.stringify({ filename: 'a.jpg', contentType: 'image/jpeg', dataBase64: 'AQID' }),
  })).toMatchObject({ status: 401 })
  expect(await api('/api/platform-logins/sspai', { method: 'PUT', body: '{bad' })).toMatchObject({ status: 400 })
  expect(await api('/api/platform-logins/sspai', {
    method: 'PUT',
    body: JSON.stringify({ token: '' }),
  })).toMatchObject({ status: 400 })
})
