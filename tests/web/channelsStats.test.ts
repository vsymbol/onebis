import { describe, expect, test } from 'vitest'
import { channelsStatsOf, formatChannelsCount } from '../../web/src/lib/channelsStats.ts'

describe('视频号发布记录互动数据', () => {
  test('只取作者回填的点赞、转发、喜欢、评论和朋友关注数', () => {
    expect(
      channelsStatsOf({
        capturedAt: '2026-12-04',
        metrics: { like: 514, share: 1410, love: 399, comment: 39, friendFollow: 6 },
      })
    ).toEqual({ like: 514, share: 1410, love: 399, comment: 39, friends: 6 })
    expect(channelsStatsOf({ capturedAt: '2026-12-04', metrics: { like: 16000 } })).toEqual({
      like: 16000,
      share: undefined,
      love: undefined,
      comment: undefined,
      friends: undefined,
    })
    expect(channelsStatsOf(null)).toEqual({
      like: undefined,
      share: undefined,
      love: undefined,
      comment: undefined,
      friends: undefined,
    })
  })

  test('显示口径与视频号一致：一万以下原数，一万以上保留一位小数的万', () => {
    expect(formatChannelsCount(0)).toBe('0')
    expect(formatChannelsCount(734)).toBe('734')
    expect(formatChannelsCount(7695)).toBe('7695')
    expect(formatChannelsCount(10000)).toBe('1万')
    expect(formatChannelsCount(17000)).toBe('1.7万')
    expect(formatChannelsCount(47000)).toBe('4.7万')
    expect(formatChannelsCount(123456)).toBe('12.3万')
  })
})
