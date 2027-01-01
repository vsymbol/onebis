/** 少数派编辑器当前使用的图片上传流程：Bearer 登录令牌换七牛上传票据，再上传到站内 CDN。 */

export const SSPAI_IMAGE_MAX_BYTES = 5 * 1024 * 1024

const TOKEN_ENDPOINT = 'https://sspai.com/api/v1/matrix/editor/attachment/upload/token/get'
const UPLOAD_ENDPOINT = 'https://upload.qiniup.com/'
const CDN_ORIGIN = 'https://cdnfile.sspai.com'
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg'])

export type SspaiErrorCode = 'login_required' | 'image_invalid' | 'image_too_large' | 'unreachable' | 'upload_failed'

export class SspaiError extends Error {
  readonly code: SspaiErrorCode

  constructor(code: SspaiErrorCode, detail?: string, cause?: unknown) {
    super(detail || code, { cause })
    this.name = 'SspaiError'
    this.code = code
  }
}

export type SspaiUploadImage = {
  filename: string
  contentType: string
  bytes: Uint8Array
}

type FetchLike = typeof fetch

function cleanFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop()?.trim() ?? ''
  return base.slice(0, 120) || 'image'
}

function errorMessage(payload: Record<string, unknown>): string {
  for (const key of ['msg', 'message', 'error']) {
    if (typeof payload[key] === 'string' && payload[key]) return payload[key]
  }
  return ''
}

async function readPayload(response: Response): Promise<Record<string, unknown>> {
  try {
    const payload = (await response.json()) as unknown
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

async function requestUploadTicket(token: string, filename: string, fetchImpl: FetchLike) {
  const url = `${TOKEN_ENDPOINT}?cname=${encodeURIComponent(filename)}`
  let response: Response
  try {
    response = await fetchImpl(url, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    })
  } catch (error) {
    throw new SspaiError('unreachable', undefined, error)
  }
  const payload = await readPayload(response)
  const data = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
    ? (payload.data as Record<string, unknown>)
    : {}
  const uploadToken = typeof data.token === 'string' ? data.token : ''
  if (response.ok && !payload.error && uploadToken) {
    return { uploadToken, key: typeof data.key === 'string' ? data.key : '' }
  }
  const message = errorMessage(payload)
  if (response.status === 401 || response.status === 403 || payload.error === 3004 || payload.error === 401 || /登录/.test(message)) {
    throw new SspaiError('login_required', message)
  }
  throw new SspaiError('upload_failed', message || `HTTP ${response.status}`)
}

/** 保存前只验证登录令牌能换取上传票据，不上传文件。 */
export async function validateSspaiToken(token: string, fetchImpl: FetchLike = fetch): Promise<void> {
  await requestUploadTicket(token, 'onebis-login-check.png', fetchImpl)
}

export async function uploadSspaiImage(
  token: string,
  image: SspaiUploadImage,
  fetchImpl: FetchLike = fetch,
): Promise<string> {
  if (!ALLOWED_TYPES.has(image.contentType) || image.bytes.byteLength === 0) {
    throw new SspaiError('image_invalid')
  }
  if (image.bytes.byteLength > SSPAI_IMAGE_MAX_BYTES) {
    throw new SspaiError('image_too_large')
  }
  const filename = cleanFilename(image.filename)
  const ticket = await requestUploadTicket(token, filename, fetchImpl)
  const form = new FormData()
  form.append('file', new Blob([Uint8Array.from(image.bytes)], { type: image.contentType }), filename)
  form.append('token', ticket.uploadToken)
  if (ticket.key) form.append('key', ticket.key)
  let response: Response
  try {
    response = await fetchImpl(UPLOAD_ENDPOINT, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(30_000),
    })
  } catch (error) {
    throw new SspaiError('unreachable', undefined, error)
  }
  const payload = await readPayload(response)
  if (!response.ok || typeof payload.key !== 'string' || !payload.key) {
    throw new SspaiError('upload_failed', errorMessage(payload) || `HTTP ${response.status}`)
  }
  return `${CDN_ORIGIN}/${payload.key}`
}
