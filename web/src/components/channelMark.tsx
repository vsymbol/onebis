import { PanelsTopLeft } from 'lucide-react'
import type { ChannelKey } from '../lib/labels.ts'
import wechatMark from '../assets/channel/wechat.svg?url'
import xiaohongshuMark from '../assets/channel/xiaohongshu.png?url'
import xMark from '../assets/channel/x.svg?url'
import weiboMark from '../assets/channel/weibo.svg?url'
import threadsMark from '../assets/channel/threads.svg?url'
import blueskyMark from '../assets/channel/bluesky.svg?url'
import mastodonMark from '../assets/channel/mastodon.svg?url'
import zhihuMark from '../assets/channel/zhihu.svg?url'
import sspaiMark from '../assets/channel/sspai.png?url'
import v2exMark from '../assets/channel/v2ex.svg?url'
import juejinMark from '../assets/channel/juejin.svg?url'
import appinnMark from '../assets/channel/appinn.png?url'
import jikeMark from '../assets/channel/jike.png?url'
import douyinMark from '../assets/channel/douyin.svg?url'
import wechatChannelsMark from '../assets/channel/wechat-channels.svg?url'
import wechatMono from '../assets/channel/mono/wechat.png?url'
import xiaohongshuMono from '../assets/channel/mono/xiaohongshu.png?url'
import xMono from '../assets/channel/mono/x.png?url'
import weiboMono from '../assets/channel/mono/weibo.png?url'
import threadsMono from '../assets/channel/mono/threads.png?url'
import blueskyMono from '../assets/channel/mono/bluesky.png?url'
import mastodonMono from '../assets/channel/mono/mastodon.png?url'
import zhihuMono from '../assets/channel/mono/zhihu.png?url'
import sspaiMono from '../assets/channel/mono/sspai.png?url'
import v2exMono from '../assets/channel/mono/v2ex.png?url'
import juejinMono from '../assets/channel/mono/juejin.png?url'
import appinnMono from '../assets/channel/mono/appinn.png?url'
import jikeMono from '../assets/channel/mono/jike.png?url'
import douyinMono from '../assets/channel/mono/douyin.png?url'
import wechatChannelsMono from '../assets/channel/mono/wechat-channels.png?url'

/** 自带底色的方标才加圆角。线标和圆形标套上圆角后，尖角会被切掉。 */
const TILES = new Set<ChannelKey>(['zhihu', 'appinn', 'jike', 'xiaohongshu'])

const BRAND: Record<Exclude<ChannelKey, 'desk'>, string> = {
  wechat: wechatMark,
  xiaohongshu: xiaohongshuMark,
  'wechat-pic': wechatMark,
  x: xMark,
  weibo: weiboMark,
  threads: threadsMark,
  bluesky: blueskyMark,
  mastodon: mastodonMark,
  zhihu: zhihuMark,
  sspai: sspaiMark,
  v2ex: v2exMark,
  juejin: juejinMark,
  appinn: appinnMark,
  jike: jikeMark,
  douyin: douyinMark,
  'wechat-channels': wechatChannelsMark,
}

const MONO: typeof BRAND = {
  wechat: wechatMono,
  xiaohongshu: xiaohongshuMono,
  'wechat-pic': wechatMono,
  x: xMono,
  weibo: weiboMono,
  threads: threadsMono,
  bluesky: blueskyMono,
  mastodon: mastodonMono,
  zhihu: zhihuMono,
  sspai: sspaiMono,
  v2ex: v2exMono,
  juejin: juejinMono,
  appinn: appinnMono,
  jike: jikeMono,
  douyin: douyinMono,
  'wechat-channels': wechatChannelsMono,
}

export function ChannelMark({
  channel,
  size = 'meta',
}: {
  channel: ChannelKey
  size?: 'rail' | 'meta'
}) {
  const className = `channel-mark${size === 'rail' ? ' is-rail' : ''}`
  if (channel === 'desk') {
    return <PanelsTopLeft className={className} aria-hidden data-channel={channel} />
  }
  const tile = TILES.has(channel) ? '' : undefined
  if (size === 'rail') {
    return (
      <>
        <img className={`${className} channel-mark-mono`} src={MONO[channel]} alt="" aria-hidden data-channel={channel} data-tile={tile} />
        <img className={`${className} channel-mark-brand`} src={BRAND[channel]} alt="" aria-hidden data-channel={channel} data-tile={tile} />
      </>
    )
  }
  return (
    <img
      className={className}
      src={BRAND[channel]}
      alt=""
      aria-hidden
      data-channel={channel}
      data-tile={tile}
    />
  )
}
