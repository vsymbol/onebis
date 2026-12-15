import { apiText } from '../locale/apiCopy.ts'
import type { StudioLocale } from '../locale.ts'

function textOf(err: unknown): string {
  if (err == null) return ''
  if (typeof err === 'string') return err
  if (err instanceof Error) {
    const cause = 'cause' in err && err.cause !== undefined ? ` ${textOf(err.cause)}` : ''
    return `${err.name} ${err.message}${cause}`
  }
  return String(err)
}

function messageFromErrorBody(raw: string): string {
  const text = raw.trim()
  if (!text) return ''
  try {
    const parsed = JSON.parse(text) as { error?: unknown; message?: unknown }
    if (typeof parsed.error === 'string' && parsed.error.trim()) return parsed.error.trim()
    if (parsed.error && typeof parsed.error === 'object') {
      const msg = (parsed.error as { message?: unknown }).message
      if (typeof msg === 'string' && msg.trim()) return msg.trim()
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim()
    return ''
  } catch {
    if (/[\u4e00-\u9fff]/.test(text) && !text.startsWith('<')) return text
    return ''
  }
}

export function explainHttpError(raw: string, fallback: string, locale: StudioLocale = 'zh'): string {
  const detail = messageFromErrorBody(raw)
  if (!detail) return fallback
  if (/[\u4e00-\u9fff]/.test(detail)) return detail
  return `${apiText(locale, 'requestRejected')}${detail}`
}

export function explainLlmError(err: unknown, locale: StudioLocale = 'zh'): string {
  const blob = textOf(err)
  if (
    /fetch failed|Failed to fetch|ECONNREFUSED|ENOTFOUND|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|NetworkError/i.test(
      blob,
    )
  ) {
    return apiText(locale, 'connectFailed')
  }
  if (/TimeoutError/i.test(blob)) {
    return apiText(locale, 'timeout')
  }
  if (err instanceof Error && err.message && /[\u4e00-\u9fff]/.test(err.message)) {
    return err.message
  }
  return apiText(locale, 'generateFailed')
}
