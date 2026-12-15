import { test, expect } from 'vitest';
import { LINE_OUTLETS, SHIP_FIELDS, SHIP_OUTLETS, mergeShip, parseShip, statsDue } from '../../src/core/ship.ts'

test('所有平台都在同一张注册表里声明字段', () => {
  for (const outlet of SHIP_OUTLETS) expect(SHIP_FIELDS[outlet].length).toBeGreaterThan(0)
})

test('一个稿件只读本产线的主平台', () => {
  const ship = parseShip({ douyin: { url: 'https://v.douyin.com/a' } }, LINE_OUTLETS.douyin, 'f.json')
  expect(ship.douyin).toEqual({ url: 'https://v.douyin.com/a', stats: '' })
  const cross = parseShip({ 'wechat-channels': {} }, LINE_OUTLETS.douyin, 'f.json')
  expect(Object.keys(cross)).toEqual(['douyin'])
  expect(cross.douyin).toEqual({ url: '', stats: '' })
  expect(() => parseShip({ kuaishou: {} }, LINE_OUTLETS.wechat, 'a.json')).toThrow(/ship 不合法/)
  expect(
    () => parseShip({ wechat: { url: 'mp.weixin.qq.com' } }, LINE_OUTLETS.wechat, 'a.json')
  ).toThrow(/链接/)
})

test('合并编辑只改写到的字段，别的平台记录不接受', () => {
  const current = parseShip({ x: { url: '', stats: '' } }, LINE_OUTLETS.x, 'p.json')
  const next = mergeShip(current, { x: { stats: '曝光 1200，回复 14' } }, LINE_OUTLETS.x, 'p.json')
  expect(next.x).toEqual({ url: '', stats: '曝光 1200，回复 14' })
  expect(() => mergeShip(current, { 'wechat-channels': null }, LINE_OUTLETS.x, 'p.json')).toThrow(/不是本平台/)
  expect(() => mergeShip(current, { kuaishou: {} }, LINE_OUTLETS.x, 'p.json')).toThrow(/ship 不合法/)
})

test('发出满七天还没写一周数据才提醒', () => {
  const ship = {
    douyin: { url: '', stats: '' },
    'wechat-channels': { url: '', stats: '播放 300' },
  }
  expect(statsDue(ship, '2026-09-01', '2026-09-07')).toEqual([])
  expect(statsDue(ship, '2026-09-01', '2026-09-08')).toEqual(['douyin'])
  expect(statsDue(ship, null, '2026-09-08')).toEqual([])
})
