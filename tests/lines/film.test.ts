import { test, expect } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { handleApi } from '../../src/server/api.ts'
import { createFilm, parseFilm, removeFilmFile } from '../../src/lines/film.ts'
import { DOUYIN_FILMS_DIR } from '../../src/paths.ts'
import { writeItemMeta } from '../../src/core/itemStore.ts'
import { nowDay } from '../../src/core/topic.ts'
import { assertStudioListOrder } from '../studioListOrder.ts'

function api(path: string, req?: { method?: string; body?: string }) {
  return handleApi(new URL(path, 'http://127.0.0.1'), req)
}

test('教育片列表与检查', () => {
  const r = api('/api/douyin')
  expect(r?.status).toBe(200)
  const payload = JSON.parse(r?.body ?? '{}') as { items: { id: string; recipe?: string; stage: string }[]; readErrors: string[] }
  const list = payload.items
  expect(payload.readErrors).toEqual([])
  expect(list.some((f) => f.id === '01')).toBeTruthy()
  expect(list.every((f) => f.recipe === undefined)).toBe(true)
  assertStudioListOrder(list)
  const check = JSON.parse(api('/api/douyin/01/readiness')?.body ?? '{}') as { exportReady: boolean; items: { id: string; done: boolean }[] }
  expect(check.items.map((item) => item.id)).toEqual(['video'])
})

test('片子只登记本平台的发出记录', () => {
  const film = parseFilm(
    JSON.stringify({
      id: 'x',
      title: '当场开口',
      recipe: 'education',
      status: 'draft',
      script: '先看那一句。',
      shots: [{ id: '1', action: 'a', voiceover: 'b', characterId: 'interview-warm-hr', still: '' }],
      cut: null,
    }),
    'x.json',
    'douyin',
  )
  expect(film.ship.douyin).toEqual({ url: '', stats: null })
  expect(film.ship['wechat-channels']).toBeUndefined()
})

test('未知平台仍会被拒绝', () => {
  expect(() =>
    parseFilm(
      JSON.stringify({
        id: 'x',
        title: '当场开口',
        recipe: 'education',
        status: 'draft',
        script: '先看那一句。',
        shots: [],
        ship: { kuaishou: { url: '' } },
        cut: null,
      }),
      'x.json',
      'douyin',
    )).toThrow(/ship/)
})

test('片子进入发布记下稿件日期', () => {
  const file = path.join(DOUYIN_FILMS_DIR, '_studio-film-ship-test', 'content.json')
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(
    file,
    `${JSON.stringify({
      id: '_studio-film-ship-test',
      title: '发出日',
      recipe: 'education',
      script: '先看那一句。',
      shots: [],
      cut: null,
      ship: {
        douyin: { publishedAt: null, url: '' },
      },
    }, null, 2)}\n`,
  )
  const meta = writeItemMeta('douyin', '_studio-film-ship-test', {
    title: '发出日',
    contentKind: 'video',
    contentType: 'film',
    stage: 'draft',
    publishedRevision: null,
    publishedAt: null,
    ship: {},
  }, file)
  try {
    const reviewed = api('/api/douyin/_studio-film-ship-test/stage', {
      method: 'POST',
      body: JSON.stringify({ stage: 'review', expectedRevision: meta.revision }),
    })
    expect(reviewed?.status, reviewed?.body).toBe(200)
    const patched = api('/api/douyin/_studio-film-ship-test/stage', {
      method: 'POST',
      body: JSON.stringify({ stage: 'published', expectedRevision: meta.revision }),
    })
    expect(patched?.status, patched?.body).toBe(200)
    const body = JSON.parse(patched?.body ?? '{}') as {
      stage: string
      publishedAt: string | null
      ship: { douyin: { url: string; stats: null } }
    }
    expect(body.stage).toBe('published')
    expect(body.publishedAt).toBe(nowDay(new Date()))
    expect(body.ship.douyin).toEqual({ url: '', stats: null })
    expect(body.ship).not.toHaveProperty('wechat-channels')
  } finally {
    rmSync(path.dirname(file), { recursive: true, force: true })
  }
})

test('连续新建两部片子各有编号', () => {
  const first = createFilm('wechat-channels', '甲')
  const second = createFilm('wechat-channels', '乙')
  try {
    expect(first.ok, first.ok ? '' : first.error).toBe(true)
    expect(second.ok, second.ok ? '' : second.error).toBe(true)
    if (!first.ok || !second.ok) return
    expect(first.film.id).toBe('01')
    expect(second.film.id).toBe('02')
    expect(first.film.line).toBe('wechat-channels')
    expect(second.film.ship.douyin).toBeUndefined()
  } finally {
    if (first.ok) removeFilmFile(first.film)
    if (second.ok) removeFilmFile(second.film)
  }
})

test('片子封面生图说明缺省为空，非字符串拒绝', () => {
  const film = parseFilm(
    JSON.stringify({ id: 'x', title: '当场开口', recipe: 'education', status: 'draft', script: '', shots: [], cut: null }),
    'x.json',
    'douyin',
  )
  expect(film.coverNote).toBe('')
  const noted = parseFilm(
    JSON.stringify({ id: 'x', title: '当场开口', recipe: 'education', status: 'draft', script: '', shots: [], cut: null, coverNote: '人物正面近景。' }),
    'x.json',
    'douyin',
  )
  expect(noted.coverNote).toBe('人物正面近景。')
  expect(() =>
    parseFilm(
      JSON.stringify({ id: 'x', title: '当场开口', recipe: 'education', status: 'draft', script: '', shots: [], cut: null, coverNote: 1 }),
      'x.json',
      'douyin',
    ),
  ).toThrow(/coverNote/)
})
