import { apiError, json, readJsonBody, requestPath, type ApiRequest, type ApiResult } from '../http.ts'
import { apiText, presentError, type ApiMessageKey } from '../locale/apiCopy.ts'
import type { StudioLocale } from '../locale.ts'
import {
  SspaiError,
  uploadSspaiImage,
  validateSspaiToken,
  type SspaiErrorCode,
} from '../core/sspaiUpload.ts'
import {
  clearSspaiLoginToken,
  readSspaiLoginToken,
  saveSspaiLoginToken,
  sspaiLoginConnected,
} from './sspaiAuth.ts'

const SSPAI_LOGIN = '/api/platform-logins/sspai'
const SSPAI_IMAGES = `${SSPAI_LOGIN}/images`

const ERROR_KEYS: Record<SspaiErrorCode, ApiMessageKey> = {
  login_required: 'sspaiLoginInvalid',
  image_invalid: 'sspaiImageInvalid',
  image_too_large: 'sspaiImageTooLarge',
  unreachable: 'sspaiUnreachable',
  upload_failed: 'sspaiUploadFailed',
}

function unexpected(error: unknown, locale: StudioLocale): ApiResult {
  const message = error instanceof Error && error.message ? presentError(error.message, locale) : apiText(locale, 'sspaiUploadFailed')
  return json(500, { error: message })
}

function sspaiFailure(error: unknown, locale: StudioLocale): ApiResult {
  if (!(error instanceof SspaiError)) return unexpected(error, locale)
  const status = error.code === 'login_required' ? 401 : error.code === 'image_too_large' ? 413 : error.code === 'image_invalid' ? 400 : 502
  return json(status, { error: apiText(locale, ERROR_KEYS[error.code]) })
}

/** 设置里的平台登录入口与少数派配图上传。当前只接入少数派，后续平台沿用同一组路径。 */
export async function handlePlatformLoginApi(u: URL, req: ApiRequest = {}): Promise<ApiResult | null> {
  const p = requestPath(u)
  if (p !== SSPAI_LOGIN && p !== SSPAI_IMAGES) return null
  const method = (req.method ?? 'GET').toUpperCase()
  const locale = req.locale ?? 'zh'

  if (p === SSPAI_LOGIN) {
    if (method === 'GET') return json(200, { connected: sspaiLoginConnected() })
    if (method === 'DELETE') {
      try {
        clearSspaiLoginToken()
      } catch (error) {
        return unexpected(error, locale)
      }
      return json(200, { connected: false })
    }
    if (method !== 'PUT') return json(405, { error: 'Method Not Allowed' })
    const parsed = readJsonBody(req.body ?? '', locale)
    if (!parsed.ok) return parsed.result
    const body = parsed.body
    const raw = typeof body.token === 'string' ? body.token.trim().replace(/^Bearer\s+/i, '') : ''
    if (!raw) return apiError(400, 'sspaiTokenRequired', locale)
    try {
      await validateSspaiToken(raw)
      saveSspaiLoginToken(raw)
    } catch (error) {
      return error instanceof SspaiError ? sspaiFailure(error, locale) : unexpected(error, locale)
    }
    return json(200, { connected: true })
  }

  if (method !== 'POST') return json(405, { error: 'Method Not Allowed' })
  const parsed = readJsonBody(req.body ?? '', locale)
  if (!parsed.ok) return parsed.result
  const body = parsed.body
  const filename = typeof body.filename === 'string' ? body.filename : ''
  const contentType = typeof body.contentType === 'string' ? body.contentType : ''
  const encoded = typeof body.dataBase64 === 'string' ? body.dataBase64.replace(/^data:[^;]+;base64,/, '') : ''
  if (!filename || !contentType || !encoded) return apiError(400, 'sspaiImageInvalid', locale)
  let token = ''
  try {
    token = readSspaiLoginToken()
  } catch (error) {
    return unexpected(error, locale)
  }
  if (!token) return apiError(401, 'sspaiLoginRequired', locale)
  try {
    const url = await uploadSspaiImage(token, {
      filename,
      contentType,
      bytes: Buffer.from(encoded, 'base64'),
    })
    return json(200, { url })
  } catch (error) {
    return sspaiFailure(error, locale)
  }
}
