import type { StudioLine } from '../ship.ts'
import type { PlatformMaterial } from '../templates.ts'
import { appinn } from './appinn.ts'
import { bluesky } from './bluesky.ts'
import { douyin } from './douyin.ts'
import { jike } from './jike.ts'
import { juejin } from './juejin.ts'
import { mastodon } from './mastodon.ts'
import { sspai } from './sspai.ts'
import { threads } from './threads.ts'
import { v2ex } from './v2ex.ts'
import { wechat } from './wechat.ts'
import { wechatChannels } from './wechat-channels.ts'
import { wechatPic } from './wechat-pic.ts'
import { weibo } from './weibo.ts'
import { x } from './x.ts'
import { xiaohongshu } from './xiaohongshu.ts'
import { zhihu } from './zhihu.ts'

/** 16 个平台各自一份内置平台资料：平台定位、平台规则与稿件模板。 */
export const PLATFORM_MATERIALS: Record<StudioLine, PlatformMaterial> = {
  wechat,
  zhihu,
  sspai,
  v2ex,
  juejin,
  appinn,
  x,
  weibo,
  threads,
  bluesky,
  mastodon,
  jike,
  xiaohongshu,
  'wechat-pic': wechatPic,
  douyin,
  'wechat-channels': wechatChannels,
}