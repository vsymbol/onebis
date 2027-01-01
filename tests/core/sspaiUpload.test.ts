import { expect, test, vi } from 'vitest'
import {
  SSPAI_IMAGE_MAX_BYTES,
  SspaiError,
  uploadSspaiImage,
  validateSspaiToken,
} from '../../src/core/sspaiUpload.ts'

const image = {
  filename: '01-routes.jpg',
  contentType: 'image/jpeg',
  bytes: new Uint8Array([1, 2, 3, 4]),
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
}

test('少数派令牌先换上传票据，再上传到站内 CDN', async () => {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.includes('/attachment/upload/token/get')) {
      return jsonResponse({ error: 0, data: { token: 'qiniu-ticket', key: 'articles/one.jpg' } })
    }
    return jsonResponse({ key: 'articles/one.jpg', hash: 'abc' })
  }) as typeof fetch

  await expect(uploadSspaiImage('login-token', image, fetchMock)).resolves.toBe(
    'https://cdnfile.sspai.com/articles/one.jpg',
  )
  expect(calls).toHaveLength(2)
  expect(calls[0].url).toBe(
    'https://sspai.com/api/v1/matrix/editor/attachment/upload/token/get?cname=01-routes.jpg',
  )
  expect(new Headers(calls[0].init?.headers).get('authorization')).toBe('Bearer login-token')
  expect(calls[1].url).toBe('https://upload.qiniup.com/')
  const form = calls[1].init?.body as FormData
  expect(form.get('token')).toBe('qiniu-ticket')
  expect(form.get('key')).toBe('articles/one.jpg')
  expect(form.get('file')).toBeInstanceOf(File)
  expect((form.get('file') as File).name).toBe('01-routes.jpg')
})

test('保存前验证令牌只申请票据，不上传文件', async () => {
  const urls: string[] = []
  const fetchMock = (async (input: RequestInfo | URL) => {
    urls.push(String(input))
    return jsonResponse({ error: 0, data: { token: 'ticket', key: '' } })
  }) as typeof fetch
  await validateSspaiToken('login-token', fetchMock)
  expect(urls).toEqual(['https://sspai.com/api/v1/matrix/editor/attachment/upload/token/get?cname=onebis-login-check.png'])
})

test('少数派要求登录时返回 login_required，网络异常返回 unreachable', async () => {
  const reject = (async () => jsonResponse({ error: 3004, msg: '请登录' })) as typeof fetch
  await expect(validateSspaiToken('expired', reject)).rejects.toMatchObject({ code: 'login_required' })
  const unauthorized = (async () => jsonResponse({ error: 401, message: 'invalid or expired jwt' }, 401)) as typeof fetch
  await expect(validateSspaiToken('expired', unauthorized)).rejects.toMatchObject({ code: 'login_required' })
  const offline = (async () => {
    throw new TypeError('fetch failed')
  }) as typeof fetch
  await expect(validateSspaiToken('token', offline)).rejects.toMatchObject({ code: 'unreachable' })
})

test('只接受 5 MB 内的 PNG/JPEG，超限和非法类型在请求前拒绝', async () => {
  const fetchMock = vi.fn() as unknown as typeof fetch
  await expect(
    uploadSspaiImage('token', { ...image, contentType: 'image/svg+xml' }, fetchMock),
  ).rejects.toMatchObject({ code: 'image_invalid' })
  await expect(
    uploadSspaiImage('token', { ...image, bytes: new Uint8Array(SSPAI_IMAGE_MAX_BYTES + 1) }, fetchMock),
  ).rejects.toMatchObject({ code: 'image_too_large' })
  expect(fetchMock).not.toHaveBeenCalled()
})

test('上传接口返回失败时保留 upload_failed 错误类型', async () => {
  const fetchMock = (async (input: RequestInfo | URL) => {
    if (String(input).includes('/token/get')) {
      return jsonResponse({ error: 0, data: { token: 'ticket', key: 'k' } })
    }
    return jsonResponse({ error: 'disk full' }, 500)
  }) as typeof fetch
  await expect(uploadSspaiImage('token', image, fetchMock)).rejects.toSatisfy(
    (error: unknown) => error instanceof SspaiError && error.code === 'upload_failed',
  )
})
