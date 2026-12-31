import { test, expect } from 'vitest';
import { LINE_OUTLETS, SHIP_FIELDS, SHIP_METRICS, SHIP_OUTLETS, applyShipPatch, changedShip, mergeShip, parseShip, sameShip, statsDue } from '../../src/core/ship.ts'

test('所有平台都在同一张注册表里声明字段和一周指标', () => {
  for (const outlet of SHIP_OUTLETS) {
    expect(SHIP_FIELDS[outlet]).toEqual(['url', 'stats'])
    expect(SHIP_METRICS[outlet].length).toBeGreaterThan(0)
    expect(new Set(SHIP_METRICS[outlet].map((spec) => spec.key)).size).toBe(SHIP_METRICS[outlet].length)
  }
})

test('一个稿件只读本产线的主平台', () => {
  const ship = parseShip({ douyin: { url: 'https://v.douyin.com/a' } }, LINE_OUTLETS.douyin, 'f.json')
  expect(ship.douyin).toEqual({ url: 'https://v.douyin.com/a', stats: null })
  const cross = parseShip({ 'wechat-channels': {} }, LINE_OUTLETS.douyin, 'f.json')
  expect(Object.keys(cross)).toEqual(['douyin'])
  expect(cross.douyin).toEqual({ url: '', stats: null })
  expect(() => parseShip({ kuaishou: {} }, LINE_OUTLETS.wechat, 'a.json')).toThrow(/ship 不合法/)
  expect(
    () => parseShip({ wechat: { url: 'mp.weixin.qq.com' } }, LINE_OUTLETS.wechat, 'a.json')
  ).toThrow(/链接/)
})

test('旧的自然文本不再读取，空记录归一为 null', () => {
  const legacy = parseShip({ x: { url: '', stats: '曝光 1200，回复 14' } }, LINE_OUTLETS.x, 'f.json')
  expect(legacy.x).toEqual({ url: '', stats: null })
})

test('合并编辑只改写到的字段，别的平台记录不接受', () => {
  const current = parseShip({ x: { url: '', stats: null } }, LINE_OUTLETS.x, 'p.json')
  const next = mergeShip(
    current,
    { x: { stats: { capturedAt: '2026-09-08', metrics: { impression: 1200, reply: 14 } } } },
    LINE_OUTLETS.x,
    'p.json'
  )
  expect(next.x).toEqual({
    url: '',
    stats: { capturedAt: '2026-09-08', metrics: { impression: 1200, reply: 14 } },
  })
  const partial = mergeShip(
    next,
    { x: { stats: { capturedAt: '2026-09-09', metrics: { repost: 3, reply: null } } } },
    LINE_OUTLETS.x,
    'p.json'
  )
  expect(partial.x).toEqual({
    url: '',
    stats: { capturedAt: '2026-09-09', metrics: { impression: 1200, repost: 3 } },
  })
  expect(mergeShip(next, { x: { stats: null } }, LINE_OUTLETS.x, 'p.json').x).toEqual({ url: '', stats: null })
  expect(() => mergeShip(current, { x: { stats: '曝光 1200' } }, LINE_OUTLETS.x, 'p.json')).toThrow(/结构化/)
  expect(() => mergeShip(current, { 'wechat-channels': null }, LINE_OUTLETS.x, 'p.json')).toThrow(/不是本平台/)
  expect(() => mergeShip(current, { kuaishou: {} }, LINE_OUTLETS.x, 'p.json')).toThrow(/ship 不合法/)
})

test('一周指标按平台声明校验数值类型和范围', () => {
  const base = parseShip({}, LINE_OUTLETS.douyin, 'd.json')
  const ok = mergeShip(
    base,
    { douyin: { stats: { capturedAt: '2026-09-08', metrics: { play: 1200, completion: 32.5, like: 48, comment: 3 } } } },
    LINE_OUTLETS.douyin,
    'd.json'
  )
  expect(ok.douyin?.stats?.metrics).toEqual({ play: 1200, completion: 32.5, like: 48, comment: 3 })
  expect(() => mergeShip(base, { douyin: { stats: { metrics: { play: 1.5 } } } }, LINE_OUTLETS.douyin, 'd.json')).toThrow(
    /整数/
  )
  expect(() =>
    mergeShip(base, { douyin: { stats: { metrics: { completion: 120 } } } }, LINE_OUTLETS.douyin, 'd.json')
  ).toThrow(/0 到 100/)
  expect(() =>
    mergeShip(base, { douyin: { stats: { metrics: { read: 10 } } } }, LINE_OUTLETS.douyin, 'd.json')
  ).toThrow(/不支持的指标/)
  expect(() =>
    mergeShip(base, { douyin: { stats: { capturedAt: '2026-13-01', metrics: { play: 3 } } } }, LINE_OUTLETS.douyin, 'd.json')
  ).toThrow(/capturedAt/)
  const appinn = mergeShip(
    parseShip({}, LINE_OUTLETS.appinn, 'a.json'),
    { appinn: { stats: { capturedAt: '2026-09-08', metrics: { listed: true, read: 20 } } } },
    LINE_OUTLETS.appinn,
    'a.json'
  )
  expect(appinn.appinn?.stats?.metrics).toEqual({ listed: true, read: 20 })
  expect(() =>
    mergeShip(parseShip({}, LINE_OUTLETS.appinn, 'a.json'), { appinn: { stats: { metrics: { listed: 1 } } } }, LINE_OUTLETS.appinn, 'a.json')
  ).toThrow(/true 或 false/)
  const auto = mergeShip(
    parseShip({}, LINE_OUTLETS.x, 'x.json'),
    { x: { stats: { metrics: { impression: 5 } } } },
    LINE_OUTLETS.x,
    'x.json'
  )
  expect(auto.x?.stats?.capturedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(
    mergeShip(auto, { x: { stats: { metrics: { impression: null } } } }, LINE_OUTLETS.x, 'x.json').x?.stats
  ).toBeNull()
})

test('发出满七天还没写一周数据才提醒', () => {
  const ship = {
    douyin: { url: '', stats: null },
    'wechat-channels': { url: '', stats: { capturedAt: '2026-09-08', metrics: { like: 300 } } },
  }
  expect(statsDue(ship, '2026-09-01', '2026-09-07')).toEqual([])
  expect(statsDue(ship, '2026-09-01', '2026-09-08')).toEqual(['douyin'])
  expect(statsDue(ship, null, '2026-09-08')).toEqual([])
})

test('编辑快照能比较、应用局部补丁并生成可回放的最小差异', () => {
  const base = parseShip({ x: { url: '', stats: null } }, LINE_OUTLETS.x, 'x.json')
  const firstPatch = {
    x: { url: 'https://x.com/onebis', stats: { capturedAt: '2026-12-31', metrics: { impression: 1200, reply: 14 } } },
  }
  const first = applyShipPatch(base, firstPatch, '2026-12-31')
  expect(first.x).toEqual({
    url: 'https://x.com/onebis',
    stats: { capturedAt: '2026-12-31', metrics: { impression: 1200, reply: 14 } },
  })
  expect(sameShip(first, mergeShip(base, firstPatch, LINE_OUTLETS.x, 'x.json'))).toBe(true)

  const second = applyShipPatch(first, { x: { stats: { metrics: { impression: null, repost: 3 } } } }, '2026-12-31')
  expect(second.x).toEqual({
    url: 'https://x.com/onebis',
    stats: { capturedAt: '2026-12-31', metrics: { reply: 14, repost: 3 } },
  })
  const delta = changedShip(first, second)
  expect(delta).toEqual({ x: { stats: { metrics: { impression: null, repost: 3 } } } })
  expect(sameShip(second, mergeShip(first, delta, LINE_OUTLETS.x, 'x.json'))).toBe(true)

  const cleared = applyShipPatch(second, { x: { stats: { metrics: { reply: null, repost: null } }, url: '' } }, '2026-12-31')
  expect(cleared.x).toEqual({ url: '', stats: null })
  expect(sameShip(cleared, mergeShip(second, changedShip(second, cleared), LINE_OUTLETS.x, 'x.json'))).toBe(true)
  expect(sameShip(second, { x: { ...second.x } })).toBe(true)
  expect(changedShip(second, second)).toBeNull()
})
