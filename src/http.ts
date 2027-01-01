import { apiText, type ApiMessageKey } from './locale/apiCopy.ts'
import type { StudioLocale } from './locale.ts'

/** Desk 与 MCP 共用的本机页面地址。 */
export const DESK_HOST = '127.0.0.1'
export const DESK_PORT = 8800
export const DESK_AUTH_COOKIE = 'onebis_desk_session'
export const DESK_SESSION_PATH = '/api/auth/session'

/** 引擎 HTTP 契约：desk 与 LLM 两个 API 处理器共用的请求 / 响应原语。 */
export type ApiResult = { status: number; body: string; type: string }
export type ApiRequest = { method?: string; body?: string; locale?: StudioLocale }

const JSON_TYPE = 'application/json; charset=utf-8'

export function requestPath(u: URL): string {
  const p = u.pathname
  return p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p
}

export function json(status: number, data: unknown): ApiResult {
  return { status, body: JSON.stringify(data), type: JSON_TYPE }
}

export function apiError(status: number, key: ApiMessageKey, locale: StudioLocale): ApiResult {
  return json(status, { error: apiText(locale, key) })
}

export function readJsonBody(
  raw: string,
  locale: StudioLocale,
): { ok: true; body: Record<string, unknown> } | { ok: false; result: ApiResult } {
  try {
    const body = JSON.parse(raw) as unknown
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, result: apiError(400, 'jsonInvalid', locale) }
    return { ok: true, body: body as Record<string, unknown> }
  } catch {
    return { ok: false, result: apiError(400, 'jsonInvalid', locale) }
  }
}
