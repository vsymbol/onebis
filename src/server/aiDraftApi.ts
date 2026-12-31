import { json, type ApiResult } from '../http.ts'
import {
  aiDraftSessionsSnapshot,
  resetAiDraftSession,
  startAiDraftSession,
} from './aiDraftStore.ts'

const CHANNEL = /^[A-Za-z0-9_-]+$/
const MAX_IDEA_LENGTH = 8000

function parseStartBody(body: string): { channel: string; id: string; idea: string } | string {
  let payload: unknown
  try {
    payload = JSON.parse(body || '{}')
  } catch {
    return '请求内容不是有效的 JSON'
  }
  if (!payload || typeof payload !== 'object') return '缺少会话参数'
  const { channel, id, idea } = payload as { channel?: unknown; id?: unknown; idea?: unknown }
  if (typeof channel !== 'string' || !CHANNEL.test(channel)) return '平台标识不正确'
  if (typeof id !== 'string' || !id.trim() || id.length > 200) return '稿件标识不正确'
  if (typeof idea !== 'string' || !idea.trim()) return '请先填写写作想法'
  if (idea.length > MAX_IDEA_LENGTH) return '写作想法过长'
  return { channel, id, idea }
}

/** AI 成稿会话 API：界面刷新或重连后读取当前进度，复制指令时在服务端建立等待会话。 */
export function handleAiDraftApi(pathname: string, method: string, body: string): ApiResult | null {
  if (pathname === '/api/ai-draft/sessions') {
    if (method === 'GET') return json(200, aiDraftSessionsSnapshot())
    if (method !== 'POST') return json(405, { error: 'Method Not Allowed' })
    const parsed = parseStartBody(body)
    if (typeof parsed === 'string') return json(400, { error: parsed })
    return json(200, { session: startAiDraftSession(parsed.channel, parsed.id, parsed.idea.trim()) })
  }
  if (!pathname.startsWith('/api/ai-draft/')) return null
  const match = /^\/api\/ai-draft\/sessions\/([^/]+)\/([^/]+)$/.exec(pathname)
  if (match && method === 'DELETE') {
    let channel: string
    let id: string
    try {
      channel = decodeURIComponent(match[1] ?? '')
      id = decodeURIComponent(match[2] ?? '')
    } catch {
      return json(400, { error: '会话标识不正确' })
    }
    if (!CHANNEL.test(channel) || !id.trim()) return json(400, { error: '会话标识不正确' })
    resetAiDraftSession(channel, id)
    return json(200, { ok: true })
  }
  return json(404, { error: 'Not Found' })
}