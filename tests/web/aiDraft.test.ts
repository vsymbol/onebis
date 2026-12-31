import { afterEach, expect, test } from 'vitest'
import { http, HttpResponse } from 'msw'
import type { AiDraftRemoteSession } from '../../src/core/aiDraft.ts'
import {
  activateAiDraft,
  applyAiDraftEvent,
  dismissAiDraft,
  getAiDraftSession,
  getRunningAiDraftKeys,
  hydrateAiDraftSessions,
  markAiDraftCopied,
  openAiDraft,
  restartAiDraft,
  setAiDraftIdea,
} from '../../web/src/lib/aiDraft.ts'
import { server } from './helpers/server.ts'

const created: Array<[string, string]> = []

function track(channel: string, id: string) {
  created.push([channel, id])
  return id
}

function remote(
  channel: string,
  id: string,
  patch: Partial<AiDraftRemoteSession> = {},
): AiDraftRemoteSession {
  return {
    channel,
    id,
    phase: 'copied',
    idea: '写一篇产品复盘',
    active: 1,
    done: [true, false, false, false, false],
    log: [],
    revision: 1,
    ...patch,
  }
}

afterEach(() => {
  for (const [channel, id] of created.splice(0)) {
    applyAiDraftEvent({ type: 'item.deleted', channel, id })
  }
})

test('复制后会话存到服务端，进度只由服务端快照推进', async () => {
  const channel = 'wechat'
  const id = track(channel, 'store-flow')
  const calls: string[] = []
  server.use(
    http.post('/api/ai-draft/sessions', async ({ request }) => {
      const body = await request.json() as { channel: string; id: string; idea: string }
      calls.push(`POST ${body.channel}/${body.id}`)
      return HttpResponse.json({ session: remote(body.channel, body.id, { idea: body.idea }) })
    }),
    http.delete('/api/ai-draft/sessions/:channel/:id', ({ params }) => {
      calls.push(`DELETE ${params.channel}/${params.id}`)
      return HttpResponse.json({ ok: true })
    }),
  )
  openAiDraft(channel, id)
  setAiDraftIdea(channel, id, '写一篇产品复盘')
  expect(getAiDraftSession(channel, id)?.phase).toBe('idle')

  await markAiDraftCopied(channel, id, '写一篇产品复盘')
  expect(calls).toContain('POST wechat/store-flow')
  const copied = getAiDraftSession(channel, id)
  expect(copied?.phase).toBe('copied')
  expect(copied?.active).toBe(1)
  expect(copied?.done).toEqual([true, false, false, false, false])
  expect(getRunningAiDraftKeys()).not.toContain(`${channel}/${id}`)

  // 稿件更新、非 AI 成稿进度和旧的本地计算路径都不能改动会话。
  expect(applyAiDraftEvent({ type: 'item.updated', channel, id })).toBe(false)
  expect(applyAiDraftEvent({ type: 'progress', channel, id, step: 'read', message: 'x' })).toBe(false)
  expect(getAiDraftSession(channel, id)?.phase).toBe('copied')

  // 服务端把每次 report_progress 转成带修订号的会话快照，前端整体替换而不是自己推算。
  expect(applyAiDraftEvent({
    type: 'ai-draft',
    channel,
    id,
    source: 'desk',
    aiRevision: 2,
    session: remote(channel, id, {
      phase: 'running',
      active: 1,
      done: [true, false, false, false, false],
      log: [{ id: 1, text: '已读取平台字段' }],
      revision: 2,
    }),
  })).toBe(true)
  const running = getAiDraftSession(channel, id)
  expect(running?.phase).toBe('running')
  expect(running?.log.at(-1)?.text).toBe('已读取平台字段')
  expect(getRunningAiDraftKeys()).toContain(`${channel}/${id}`)

  applyAiDraftEvent({
    type: 'ai-draft',
    channel,
    id,
    source: 'desk',
    aiRevision: 4,
    session: remote(channel, id, {
      phase: 'done',
      active: 4,
      done: [true, true, true, true, true],
      log: [{ id: 1, text: '已读取平台字段' }, { id: 2, text: '稿件已保存' }],
      revision: 4,
    }),
  })
  expect(getAiDraftSession(channel, id)?.phase).toBe('done')
  expect(getAiDraftSession(channel, id)?.done).toEqual([true, true, true, true, true])
  expect(getRunningAiDraftKeys()).not.toContain(`${channel}/${id}`)

  // 乱序到达的旧快照不能把完成态倒回运行态。
  applyAiDraftEvent({
    type: 'ai-draft',
    channel,
    id,
    source: 'desk',
    aiRevision: 3,
    session: remote(channel, id, { phase: 'running', revision: 3 }),
  })
  expect(getAiDraftSession(channel, id)?.phase).toBe('done')

  await restartAiDraft(channel, id)
  expect(calls).toContain('DELETE wechat/store-flow')
  const restarted = getAiDraftSession(channel, id)
  expect(restarted?.phase).toBe('idle')
  expect(restarted?.idea).toBe('写一篇产品复盘')
  expect(restarted?.done).toEqual([false, false, false, false, false])
})

test('刷新后从服务端恢复会话，重连快照不会覆盖更新的实时进度', async () => {
  const channel = 'xiaohongshu'
  const id = track(channel, 'restore-flow')
  const snapshots: Array<{ revision: number; sessions: AiDraftRemoteSession[] }> = []
  server.use(http.get('/api/ai-draft/sessions', () => HttpResponse.json(snapshots.shift() ?? { revision: 0, sessions: [] })))

  const running = remote(channel, id, {
    phase: 'running',
    active: 2,
    done: [true, true, false, false, false],
    log: [{ id: 1, text: '已定题' }],
    revision: 5,
  })
  snapshots.push({ revision: 5, sessions: [running] })
  await hydrateAiDraftSessions()
  expect(getAiDraftSession(channel, id)?.phase).toBe('running')
  expect(getAiDraftSession(channel, id)?.panelOpen).toBe(true)
  expect(getRunningAiDraftKeys()).toContain(`${channel}/${id}`)

  applyAiDraftEvent({
    type: 'ai-draft',
    channel,
    id,
    source: 'desk',
    aiRevision: 6,
    session: remote(channel, id, {
      phase: 'running',
      active: 3,
      done: [true, true, true, false, false],
      log: [{ id: 1, text: '已定题' }, { id: 2, text: '正在撰写' }],
      revision: 6,
    }),
  })
  expect(getAiDraftSession(channel, id)?.active).toBe(3)

  // 请求发出后到达的旧快照（修订号 4）不能覆盖 SSE 已经推进到修订号 6 的会话。
  snapshots.push({ revision: 4, sessions: [remote(channel, id, { revision: 4 })] })
  await hydrateAiDraftSessions()
  expect(getAiDraftSession(channel, id)?.remoteRevision).toBe(6)
  expect(getAiDraftSession(channel, id)?.active).toBe(3)

  // 完成态刷新后恢复会话，但不再自动弹出；切回已完成的稿件也不会重新弹窗。
  const doneId = track(channel, 'done-restore')
  snapshots.push({
    revision: 8,
    sessions: [remote(channel, doneId, { phase: 'done', active: 4, done: [true, true, true, true, true], revision: 8 })],
  })
  await hydrateAiDraftSessions()
  expect(getAiDraftSession(channel, doneId)?.phase).toBe('done')
  expect(getAiDraftSession(channel, doneId)?.panelOpen).toBe(false)
  activateAiDraft(channel, doneId)
  expect(getAiDraftSession(channel, doneId)?.panelOpen).toBe(false)

  // 未完成终态与完成态一样不算运行中，刷新或切回不自动弹窗。
  const failedId = track(channel, 'failed-restore')
  snapshots.push({
    revision: 12,
    sessions: [remote(channel, failedId, {
      phase: 'failed',
      active: 3,
      done: [true, true, true, false, false],
      log: [{ id: 1, text: '外部工具中断' }],
      revision: 12,
    })],
  })
  await hydrateAiDraftSessions()
  expect(getAiDraftSession(channel, failedId)?.phase).toBe('failed')
  expect(getAiDraftSession(channel, failedId)?.panelOpen).toBe(false)
  activateAiDraft(channel, failedId)
  expect(getAiDraftSession(channel, failedId)?.panelOpen).toBe(false)
  expect(getRunningAiDraftKeys()).not.toContain(`${channel}/${failedId}`)

  // 等待调用和运行中的稿件切回来仍恢复弹窗，展示进展。
  for (const phase of ['copied', 'running'] as const) {
    snapshots.push({
      revision: 9,
      sessions: [remote(channel, id, { phase, revision: 9 })],
    })
    await hydrateAiDraftSessions()
    expect(getAiDraftSession(channel, id)?.phase).toBe(phase)
    dismissAiDraft(channel, id)
    expect(getAiDraftSession(channel, id)?.panelOpen).toBe(false)
    activateAiDraft(channel, id)
    expect(getAiDraftSession(channel, id)?.phase).toBe(phase)
    expect(getAiDraftSession(channel, id)?.panelOpen).toBe(true)
  }

  // 刷新时服务端已没有该会话（完成后再写一轮或稿件被删），本地镜像跟着清掉。
  snapshots.push({ revision: 10, sessions: [] })
  await hydrateAiDraftSessions()
  expect(getAiDraftSession(channel, id)).toBeNull()
})

test('多个稿件并行运行，收起或删除一个不影响另一个', async () => {
  const first = ['wechat', track('wechat', 'parallel-a')] as const
  const second = ['xiaohongshu', track('xiaohongshu', 'parallel-b')] as const
  server.use(
    http.post('/api/ai-draft/sessions', async ({ request }) => {
      const body = await request.json() as { channel: string; id: string; idea: string }
      return HttpResponse.json({ session: remote(body.channel, body.id, { idea: body.idea }) })
    }),
  )
  for (const [channel, id] of [first, second]) {
    openAiDraft(channel, id)
    await markAiDraftCopied(channel, id, '并行写作')
    applyAiDraftEvent({
      type: 'ai-draft',
      channel,
      id,
      source: 'desk',
      aiRevision: 2,
      session: remote(channel, id, { phase: 'running', revision: 2 }),
    })
  }
  expect(getRunningAiDraftKeys()).toEqual([`${first[0]}/${first[1]}`, `${second[0]}/${second[1]}`])

  dismissAiDraft(first[0], first[1])
  expect(getAiDraftSession(first[0], first[1])?.panelOpen).toBe(false)
  expect(getRunningAiDraftKeys()).toHaveLength(2)

  applyAiDraftEvent({ type: 'item.deleted', channel: first[0], id: first[1] })
  expect(getAiDraftSession(first[0], first[1])).toBeNull()
  expect(getRunningAiDraftKeys()).toEqual([`${second[0]}/${second[1]}`])
  expect(getAiDraftSession(second[0], second[1])?.phase).toBe('running')
})

test('服务端请求失败时把错误交给界面提示，不伪造成已复制状态', async () => {
  const channel = 'wechat'
  const id = track(channel, 'sync-failed')
  server.use(
    http.post('/api/ai-draft/sessions', () =>
      HttpResponse.json({ error: '本地进度服务暂时不可用' }, { status: 503 }),
    ),
  )
  openAiDraft(channel, id)
  setAiDraftIdea(channel, id, '写一篇失败尝试')
  await expect(markAiDraftCopied(channel, id, '写一篇失败尝试')).rejects.toThrow('本地进度服务暂时不可用')
  expect(getAiDraftSession(channel, id)?.phase).toBe('idle')
})
