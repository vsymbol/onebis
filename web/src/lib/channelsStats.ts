import type { ShipStats } from '../../../src/core/ship.ts'

/**
 * 视频号底栏的互动数量和朋友关注数只来自作者在发布记录里回填的真实“一周数据”，
 * 没有回填就不显示数字（与真机零互动、无朋友关注时的底栏一致），预览不编造数字。
 */
export type ChannelsStats = {
  like?: number
  share?: number
  love?: number
  comment?: number
  friends?: number
}

function countOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/** 从结构化的视频号一周指标取底栏数字；没填写的项保持 undefined。 */
export function channelsStatsOf(stats: ShipStats | null | undefined): ChannelsStats {
  const metrics = stats?.metrics ?? {}
  return {
    like: countOf(metrics.like),
    share: countOf(metrics.share),
    love: countOf(metrics.love),
    comment: countOf(metrics.comment),
    friends: countOf(metrics.friendFollow),
  }
}

/** 与视频号一致：不足一万显示原数，一万以上按“1.7万”保留一位小数。 */
export function formatChannelsCount(count: number): string {
  if (count < 10000) return String(Math.round(count))
  return `${Math.round(count / 1000) / 10}万`
}
