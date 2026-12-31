import { afterEach, expect, test } from 'vitest'
import { emitStudioEvent } from '../../src/core/events.ts'
import { handleAiDraftApi } from '../../src/server/aiDraftApi.ts'
import {
  aiDraftSessionsSnapshot,
  applyAiDraftFinish,
  applyAiDraftProgress,
  applyAiDraftStart,
  markAiDraftStarted,
  resetAiDraftSession,
  startAiDraftSession,
} from '../../src/server/aiDraftStore.ts'

const created: Array<[string, string]> = []

function track(channel: string, id: string) {
  created.push([channel, id])
  return { channel, id }
}

afterEach(() => {
  for (const [channel, id] of created.splice(0)) resetAiDraftSession(channel, id)
})

test('服务端会话：复制后等待，start_ai_draft 进入运行，中间进度推进，finish_ai_draft 完成', () => {
  const { channel, id } = track('wechat', 'server-flow')
  const started = startAiDraftSession(channel, id, '写一篇产品复盘')
  expect(started.phase).toBe('copied')
  expect(started.active).toBe(1)
  expect(started.done).toEqual([true, false, false, false, false])
  expect(started.log).toEqual([])
  expect(aiDraftSessionsSnapshot().sessions.some((row) => row.id === id)).toBe(true)

  // 没发起过的稿件不会建立会话；start 只接受已发起的等待或运行中会话。
  expect(applyAiDraftStart(channel, 'unknown-flow', 'x')).toBe(false)
  expect(applyAiDraftProgress({ channel, id: 'unknown-flow', step: 'research', message: 'x' })).toBe(false)

  expect(applyAiDraftStart(channel, id, '开始读取平台与技能')).toBe(true)
  const running = aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)
  expect(running?.phase).toBe('running')
  expect(running?.active).toBe(1)
  expect(running?.done).toEqual([true, false, false, false, false])
  expect(running?.log.map((row) => row.text)).toEqual(['开始读取平台与技能'])

  // 重复 start 不重写日志、不回退进度。
  expect(applyAiDraftStart(channel, id, '开始读取平台与技能')).toBe(true)
  expect(aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)?.log).toHaveLength(1)

  expect(applyAiDraftProgress({ channel, id, step: 'research', message: '已定题' })).toBe(true)
  expect(applyAiDraftProgress({ channel, id, step: 'write', message: '已写回第 1 段' })).toBe(true)
  expect(applyAiDraftProgress({ channel, id, step: 'verify', message: '校验中' })).toBe(true)
  const verify = aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)
  expect(verify?.active).toBe(4)
  expect(verify?.done).toEqual([true, true, true, true, false])
  expect(verify?.log).toHaveLength(4)

  // 未知步骤被消费但不推进；迟到的 start 不会把已推进的进度倒回第一步。
  expect(applyAiDraftProgress({ channel, id, step: 'other', message: '未知' })).toBe(true)
  expect(applyAiDraftStart(channel, id, '迟到开始')).toBe(false)
  expect(aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)?.active).toBe(4)

  expect(applyAiDraftFinish(channel, id, 'completed', '成稿已写回并核对通过')).toBe(true)
  const done = aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)
  expect(done?.phase).toBe('done')
  expect(done?.active).toBe(4)
  expect(done?.done).toEqual([true, true, true, true, true])
  expect(done?.log).toHaveLength(5)

  // 完成后迟到或未知进度不再改状态。
  expect(applyAiDraftProgress({ channel, id, step: 'research', message: '迟到' })).toBe(false)
  expect(applyAiDraftStart(channel, id, '迟到')).toBe(false)
  expect(applyAiDraftFinish(channel, id, 'failed', '迟到')).toBe(false)
  expect(markAiDraftStarted(channel, id)).toBe(false)
  expect(aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)?.log).toHaveLength(5)

  resetAiDraftSession(channel, id)
  expect(aiDraftSessionsSnapshot().sessions.some((row) => row.id === id)).toBe(false)
})

test('等待调用时外部 AI 一调用稿件工具就进入运行态，随后仍可补 start_ai_draft 日志', () => {
  const { channel, id } = track('wechat', 'mcp-call-start')
  startAiDraftSession(channel, id, '写一篇复盘')
  expect(markAiDraftStarted(channel, 'unknown-call-start')).toBe(false)
  expect(markAiDraftStarted(channel, id)).toBe(true)
  const started = aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)
  expect(started?.phase).toBe('running')
  expect(started?.active).toBe(1)
  expect(started?.done).toEqual([true, false, false, false, false])
  expect(started?.log).toEqual([])

  // 工具调用先触发运行，随后 start_ai_draft 仍能补上启动说明且不重置进度。
  expect(applyAiDraftStart(channel, id, '开始读取稿件')).toBe(true)
  expect(aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)?.log.map((row) => row.text)).toEqual(['开始读取稿件'])
  expect(markAiDraftStarted(channel, id)).toBe(false)
  applyAiDraftProgress({ channel, id, step: 'research', message: '已定题' })
  expect(aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)?.active).toBe(2)
})

test('finish_ai_draft(failed) 进入未完成终态并停止后续进度', () => {
  const { channel, id } = track('xiaohongshu', 'failed-flow')
  startAiDraftSession(channel, id, '写一篇失败复盘')
  applyAiDraftStart(channel, id, '开始写作')
  applyAiDraftProgress({ channel, id, step: 'write', message: '已写回第 1 段' })
  expect(applyAiDraftFinish(channel, id, 'failed', '外部工具中断')).toBe(true)
  const failed = aiDraftSessionsSnapshot().sessions.find((row) => row.id === id)
  expect(failed?.phase).toBe('failed')
  expect(failed?.active).toBe(3)
  expect(failed?.done).toEqual([true, true, true, false, false])
  expect(failed?.log.map((row) => row.text)).toEqual(['开始写作', '已写回第 1 段', '外部工具中断'])
  expect(applyAiDraftProgress({ channel, id, step: 'verify', message: '迟到' })).toBe(false)
  expect(applyAiDraftStart(channel, id, '迟到')).toBe(false)
  expect(applyAiDraftFinish(channel, id, 'completed', '迟到')).toBe(false)
})

test('会话 API：读取快照、建立等待会话、参数校验与再写一轮重置', () => {
  const { channel, id } = track('xiaohongshu', 'api-flow')
  const createdResponse = handleAiDraftApi(
    '/api/ai-draft/sessions',
    'POST',
    JSON.stringify({ channel, id, idea: '  写一篇产品复盘  ' }),
  )
  expect(createdResponse?.status).toBe(200)
  const createdBody = JSON.parse(createdResponse?.body ?? '{}') as { session: { idea: string; phase: string } }
  expect(createdBody.session.idea).toBe('写一篇产品复盘')
  expect(createdBody.session.phase).toBe('copied')

  const snapshot = handleAiDraftApi('/api/ai-draft/sessions', 'GET', '')
  expect(snapshot?.status).toBe(200)
  const snapshotBody = JSON.parse(snapshot?.body ?? '{}') as { revision: number; sessions: Array<{ id: string }> }
  expect(snapshotBody.revision).toBeGreaterThan(0)
  expect(snapshotBody.sessions.some((row) => row.id === id)).toBe(true)

  expect(handleAiDraftApi('/api/ai-draft/sessions', 'POST', '{bad json')?.status).toBe(400)
  expect(handleAiDraftApi('/api/ai-draft/sessions', 'POST', JSON.stringify({ channel, id, idea: '   ' }))?.status).toBe(400)
  expect(handleAiDraftApi('/api/ai-draft/sessions', 'POST', JSON.stringify({ channel: 'a/b', id, idea: 'x' }))?.status).toBe(400)
  expect(handleAiDraftApi('/api/ai-draft/sessions', 'PUT', '')?.status).toBe(405)
  expect(handleAiDraftApi('/api/ai-draft/unknown', 'GET', '')?.status).toBe(404)

  const reset = handleAiDraftApi(`/api/ai-draft/sessions/${channel}/${id}`, 'DELETE', '')
  expect(reset?.status).toBe(200)
  expect(aiDraftSessionsSnapshot().sessions.some((row) => row.id === id)).toBe(false)
})

test('多个平台与稿件并行运行，删除稿件只清掉它自己的会话', () => {
  const first = track('wechat', 'parallel-server-a')
  const second = track('xiaohongshu', 'parallel-server-b')
  startAiDraftSession(first.channel, first.id, '并行一')
  startAiDraftSession(second.channel, second.id, '并行二')
  applyAiDraftStart(first.channel, first.id, '开始')
  applyAiDraftStart(second.channel, second.id, '开始')
  applyAiDraftProgress({ ...first, step: 'research', message: '定题' })
  applyAiDraftProgress({ ...second, step: 'write', message: '写作' })
  const running = aiDraftSessionsSnapshot().sessions.filter((row) => row.id === first.id || row.id === second.id)
  expect(running.filter((row) => row.phase === 'running')).toHaveLength(2)

  emitStudioEvent({ type: 'item.deleted', channel: first.channel, id: first.id, source: 'desk' })
  const after = aiDraftSessionsSnapshot().sessions
  expect(after.some((row) => row.id === first.id)).toBe(false)
  expect(after.find((row) => row.id === second.id)?.phase).toBe('running')
})
