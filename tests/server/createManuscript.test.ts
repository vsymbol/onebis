import { rmSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { nextDocumentTitle, untitledDocumentTitle } from '../../src/core/documentTitle.ts'
import { channelItemsDir } from '../../src/paths.ts'
import { handleApi, handleDeskCreate } from '../../src/server/api.ts'
import { getAdapter } from '../../src/channels/registry.ts'
import { LINE_OUTLETS, manuscriptApiOfLine, type StudioLine } from '../../src/core/ship.ts'
import { assertWriteAllowed } from '../../src/core/save.ts'

function titlesOf(apiPath: string): string[] {
  const payload = JSON.parse(handleApi(new URL(apiPath, 'http://127.0.0.1'))?.body ?? '{"items":[]}') as { title: string }[] | { items: { title: string }[] }
  const list = Array.isArray(payload) ? payload : payload.items
  return list.map((row) => row.title)
}

async function create(apiPath: string, locale: 'zh' | 'en' = 'zh') {
  const result = await handleDeskCreate(new URL(apiPath, 'http://127.0.0.1'), {
    method: 'POST',
    body: '{}',
    locale,
  })
  expect(result?.status, result?.body).toBe(200)
  return JSON.parse(result?.body ?? '{}') as { id: string; title: string; stage: string }
}

function remove(channel: string, id: string) {
  rmSync(path.join(channelItemsDir(channel), id), { recursive: true, force: true })
}

test('每条稿件产线都注册适配器、列表接口和新建入口', async () => {
  const created: { channel: string; id: string }[] = []
  try {
    for (const line of Object.keys(LINE_OUTLETS) as StudioLine[]) {
      expect(getAdapter(line), line).toBeDefined()
      expect(assertWriteAllowed(path.join(channelItemsDir(line), 'probe.json')), line).toBeTruthy()
      const api = manuscriptApiOfLine(line)
      const list = handleApi(new URL(api, 'http://127.0.0.1'))
      expect(list?.status, `${line} list`).toBe(200)
      const response = await handleDeskCreate(new URL(api, 'http://127.0.0.1'), {
        method: 'POST',
        body: '{}',
      })
      expect(response?.status, `${line} create`).toBe(200)
      const detail = JSON.parse(response?.body ?? '{}') as { id?: string }
      if (detail.id) created.push({ channel: line, id: detail.id })
    }
  } finally {
    for (const item of created) remove(item.channel, item.id)
  }
})

test('各平台稿单新建都带上不冲突的标题', async () => {
  const cases = [
    { api: '/api/articles', channel: 'wechat' },
    { api: '/api/x', channel: 'x' },
    { api: '/api/douyin', channel: 'douyin' },
  ]
  const created: { channel: string; id: string }[] = []
  try {
    for (const item of cases) {
      const before = titlesOf(item.api)
      const first = await create(item.api)
      created.push({ channel: item.channel, id: first.id })
      expect(first.stage).toBe('draft')
      expect(first.title).toBe(nextDocumentTitle(before, '未命名'))
      const second = await create(item.api)
      created.push({ channel: item.channel, id: second.id })
      expect(second.id).not.toBe(first.id)
      expect(second.title).toBe(nextDocumentTitle([...before, first.title], '未命名'))
      expect(second.title).not.toBe(first.title)
    }
  } finally {
    for (const item of created) remove(item.channel, item.id)
  }
})

test('同时新建两篇不会撞上同一个标题', async () => {
  const [first, second] = await Promise.all([create('/api/jike'), create('/api/jike')])
  try {
    expect(first.id).not.toBe(second.id)
    expect(new Set([first.title, second.title]).size).toBe(2)
    expect([first.title, second.title].every((title) => title === '未命名' || title.startsWith('未命名 '))).toBe(true)
  } finally {
    remove('jike', first.id)
    remove('jike', second.id)
  }
})

test('英文界面的默认标题是 Untitled', async () => {
  const before = titlesOf('/api/sspai')
  const created = await create('/api/sspai', 'en')
  try {
    expect(created.title).toBe(nextDocumentTitle(before, untitledDocumentTitle('en')))
  } finally {
    remove('sspai', created.id)
  }
})

test('不是新建请求时不拦截', async () => {
  expect(await handleDeskCreate(new URL('/api/articles', 'http://127.0.0.1'))).toBeNull()
  expect(await handleDeskCreate(new URL('/api/articles/01/stage', 'http://127.0.0.1'), { method: 'POST', body: '{}' })).toBeNull()
})
