import type { SVGProps } from 'react'

type PlatformIconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number }

function iconProps(size: number, props: PlatformIconProps, name: string) {
  const { size: _size, ...rest } = props
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    'data-preview-icon': name,
    ...rest,
  }
}

/** 中文客户端常见的回弯分享/转发箭头（小红书、知乎、微信、视频号、Bluesky 等）。 */
export function CurvedShareIcon({ size = 24, strokeWidth = 1.8, filled = false, ...rest }: PlatformIconProps & { filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="3.2 3.2 19.3 19.3" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-preview-icon="curved-share" {...rest}>
      <path
        d="M14.5 4.8 21.5 12 14.5 19.2V14.6C9.8 14.6 6.4 16.4 4.2 20.2 4.2 13.2 8.4 7.2 14.5 6.4Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke={filled ? 'none' : 'currentColor'}
      />
    </svg>
  )
}

/** 微信系底栏四个动作（视频号、公众号文章、公众号贴图共用）：按微信 8.0.81/8.0.80 实机描边绘制，28dp 框、1.4dp 细线；viewBox 外扩 2% 使墨迹外框为 21.3dp。 */
function channelsIconProps(size: number, strokeWidth: number, props: PlatformIconProps, name: string) {
  const { size: _size, ...rest } = props
  return {
    width: size,
    height: size,
    viewBox: '-0.56 -0.56 29.12 29.12',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    'data-preview-icon': name,
    ...rest,
  }
}

/** 视频号赞：左侧窄袖口接向上拇指，掌底与袖口连成一条直线。 */
export function ChannelsThumbIcon({ size = 28, strokeWidth = 1.4, ...rest }: PlatformIconProps & { strokeWidth?: number }) {
  return (
    <svg {...channelsIconProps(size, strokeWidth, rest, 'channels-thumb')}>
      <path d="M4.5 24.3V13.7c0-.8.5-1.3 1.3-1.6l4.8-.7c.9-.5 1.5-1.8 1.9-3.2.4-1.6.9-4.8 2.7-4.8 1.5 0 2.3 2.1 2.3 4.6 0 1.4-.2 2.7-.6 3.6h7.1c.9 0 1.3.6 1.1 1.5l-1.6 9.1c-.2 1.2-1 2-2.1 2Z" />
      <path d="M8.7 13.6v10.7" />
    </svg>
  )
}

/** 视频号转发：尖顶三角箭头朝右，弧形尾巴收在左下角。 */
export function ChannelsShareIcon({ size = 28, strokeWidth = 1.4, ...rest }: PlatformIconProps & { strokeWidth?: number }) {
  return (
    <svg {...channelsIconProps(size, strokeWidth, rest, 'channels-share')}>
      <path d="M15 3.5 23.7 12.9 14.5 21.6v-4.7s-4.7.4-6.1 2.4c-1.1 1.6-1.8 3.1-3.8 4.9-.3-4 .5-7.2 2-9.4 1.7-2.5 4.3-4.2 7.9-6.4Z" />
    </svg>
  )
}

/** 视频号喜欢：宽心形轮廓，顶部两瓣圆、底部收尖。 */
export function ChannelsHeartIcon({ size = 28, strokeWidth = 1.4, ...rest }: PlatformIconProps & { strokeWidth?: number }) {
  return (
    <svg {...channelsIconProps(size, strokeWidth, rest, 'channels-heart')}>
      <path d="M14 23.1c-1.4-1.2-10.1-7.5-10.1-13.5 0-2.7 2.1-4.6 4.7-4.6 2.2 0 4.4 1.3 5.4 3.6 1-2.3 3.2-3.6 5.4-3.6 2.6 0 4.7 1.9 4.7 4.6 0 6-8.7 12.3-10.1 13.5Z" />
    </svg>
  )
}

/** 视频号评论：圆角方形气泡，左下角带向下的尖尾。 */
export function ChannelsCommentIcon({ size = 28, strokeWidth = 1.4, ...rest }: PlatformIconProps & { strokeWidth?: number }) {
  return (
    <svg {...channelsIconProps(size, strokeWidth, rest, 'channels-comment')}>
      <path d="M6.4 5.8h14.3a2.8 2.8 0 0 1 2.8 2.8v8.1a2.8 2.8 0 0 1-2.8 2.8h-6.3l-4.6 3.6-1.5-3.6H6.4a2.8 2.8 0 0 1-2.8-2.8V8.6a2.8 2.8 0 0 1 2.8-2.8Z" />
    </svg>
  )
}

/** 抖音右侧栏的实心分享箭头。 */
export function DouyinShareIcon(props: PlatformIconProps) {
  return <CurvedShareIcon {...props} filled />
}

/** 微博、即刻等平台带方框外跳箭头的转发图标。 */
export function BoxShareIcon({ size = 24, strokeWidth = 1.8, ...rest }: PlatformIconProps & { strokeWidth?: number }) {
  return (
    <svg {...iconProps(size, { strokeWidth, ...rest } as PlatformIconProps, 'box-share')}>
      <path d="M11.5 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-5" />
      <path d="M13.5 4H20v6.5" />
      <path d="m20 4-8.2 8.2" />
    </svg>
  )
}

/** 知乎赞同：圆角描边三角。 */
export function ZhihuAgreeIcon({ size = 24, strokeWidth = 1.9, ...rest }: PlatformIconProps & { strokeWidth?: number }) {
  return (
    <svg {...iconProps(size, { strokeWidth, ...rest } as PlatformIconProps, 'zhihu-agree')}>
      <path d="M12 2.6 21.6 20.4H2.4Z" />
    </svg>
  )
}

/** 知乎反对：向下的圆角描边三角，不是拇指朝下。 */
export function ZhihuOpposeIcon({ size = 24, strokeWidth = 1.9, ...rest }: PlatformIconProps & { strokeWidth?: number }) {
  return (
    <svg {...iconProps(size, { strokeWidth, ...rest } as PlatformIconProps, 'zhihu-oppose')}>
      <path d="M12 21.4 2.4 3.6h19.2Z" />
    </svg>
  )
}

/** 知乎收藏：宽五角星圆角描边。 */
export function ZhihuStarIcon({ size = 24, strokeWidth = 1.8, ...rest }: PlatformIconProps & { strokeWidth?: number }) {
  return (
    <svg {...iconProps(size, { strokeWidth, ...rest } as PlatformIconProps, 'zhihu-star')}>
      <path d="M12 2.1 15.1 8.3 22 9.2 17 14.2 18.2 21.2 12 17.9 5.8 21.2 7 14.2 2 9.2 8.9 8.3Z" />
    </svg>
  )
}

/** 知乎评论：尾巴在右下角的圆气泡。 */
export function ZhihuCommentIcon({ size = 24, strokeWidth = 1.8, ...rest }: PlatformIconProps & { strokeWidth?: number }) {
  return (
    <svg {...iconProps(size, { strokeWidth, ...rest } as PlatformIconProps, 'zhihu-comment')}>
      <g transform="translate(24 0) scale(-1 1)">
        <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      </g>
    </svg>
  )
}

/** 知乎底栏更多：三颗实心圆点，不是细线小点。 */
export function ZhihuMoreIcon({ size = 24, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-preview-icon="zhihu-more" {...rest}>
      <circle cx="12" cy="5" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="12" cy="19" r="1.7" />
    </svg>
  )
}

/** 知乎底栏首页：实心房屋轮廓，中间保留门缝。 */
export function ZhihuHomeIcon({ size = 28, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-preview-icon="zhihu-home" {...rest}>
      <path d="M11.1 3.1a1.4 1.4 0 0 1 1.8 0l8.2 7.1c.4.4.7.9.7 1.5v7.8c0 1-.8 1.8-1.8 1.8h-4.4v-6a1 1 0 0 0-1-1h-5.2a1 1 0 0 0-1 1v6H6c-1 0-1.8-.8-1.8-1.8v-7.8c0-.6.2-1.1.7-1.5z" />
      <path d="M12 11.8v3.6" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

/** 知乎底栏消息：圆角方气泡，左下角带尾巴和圆点。 */
export function ZhihuMessageIcon({ size = 28, ...rest }: PlatformIconProps) {
  return (
    <svg {...iconProps(size, { strokeWidth: 2, ...rest } as PlatformIconProps, 'zhihu-message')}>
      <path d="M6.8 4.5h10.4A3.3 3.3 0 0 1 20.5 7.8v7.4a3.3 3.3 0 0 1-3.3 3.3H9.4l-3.5 2.6c-.5.4-1.2 0-1.2-.6V7.8a3.3 3.3 0 0 1 2.1-3.3Z" />
      <circle cx="8.6" cy="11.6" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** X 底栏首页：实心房屋剪影，底部留门洞。 */
export function XHomeIcon({ size = 24, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-preview-icon="x-home" {...rest}>
      <path fillRule="evenodd" clipRule="evenodd" d="M12 2.5 2.6 10.6V21h6.1v-5.8h6.6V21h6.1V10.6L12 2.5Zm0 8.9c-.7 0-1.2.5-1.2 1.2V19h2.4v-6.4c0-.7-.5-1.2-1.2-1.2Z" />
    </svg>
  )
}

/** 微博 16.12.1 的赞按钮是红包形图标，不是拇指。 */
export function WeiboLikeIcon({ size = 24, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" data-preview-icon="weibo-like" {...rest}>
      <rect x="4" y="3.2" width="16" height="17.6" rx="4.4" fill="#F95F3C" />
      <path d="M4.8 7.4c2.3 1.5 4.6 3 7.2 4.7 2.6-1.7 4.9-3.2 7.2-4.7" fill="none" stroke="#FFD9A0" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="12" cy="12.8" r="3.2" fill="#FFE3A8" />
      <path d="M10.5 12.1h3" fill="none" stroke="#F4A257" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  )
}
/** 知乎详情顶栏返回箭头：约 14dp 宽、20dp 高，圆角描边。 */
export function ZhihuBackIcon({ size = 24, ...rest }: PlatformIconProps) {
  return (
    <svg {...iconProps(size, { strokeWidth: 2.2, ...rest } as PlatformIconProps, 'zhihu-back')}>
      <path d="M17.5 3 6.8 12l10.7 9" />
    </svg>
  )
}

/** 抖音详情右侧栏的实心心形赞（实心白色，不是描边）。 */
export function DouyinHeartIcon({ size = 28, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="currentColor" aria-hidden="true" data-preview-icon="douyin-heart" {...rest}>
      <path d="M14 25.6C12.6 24.4 2.8 17.6 2.8 10.7 2.8 7.2 5.4 4.6 8.7 4.6c2.2 0 4.2 1.2 5.3 3.1 1.1-1.9 3.1-3.1 5.3-3.1 3.3 0 5.9 2.6 5.9 6.1 0 6.9-9.8 13.7-11.2 14.9Z" />
    </svg>
  )
}

/** 抖音详情右侧栏的实心五角星收藏。 */
export function DouyinStarIcon({ size = 28, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="currentColor" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" aria-hidden="true" data-preview-icon="douyin-star" {...rest}>
      <path d="M14 3.6 17.6 10.7 25.4 11.9 19.8 17.4 21.1 25.2 14 21.5 6.9 25.2 8.2 17.4 2.6 11.9 10.4 10.7Z" />
    </svg>
  )
}

/** 抖音详情右侧栏的实心圆气泡评论，三个圆点为镂空。 */
export function DouyinCommentIcon({ size = 28, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="currentColor" aria-hidden="true" data-preview-icon="douyin-comment" {...rest}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M14 4.4c6.2 0 11.2 4.1 11.2 9.1S20.2 22.6 14 22.6c-1 0-2-.1-2.9-.3l-3.3 2.1c-.7.4-1.5-.1-1.5-.9v-2.9C3.9 18.5 2.8 16.2 2.8 13.5 2.8 8.5 7.8 4.4 14 4.4Zm-4.8 9.1a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0Zm4.9 0a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0Zm4.8 0a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0Z"
      />
    </svg>
  )
}

/** 即刻底栏“即刻镇”：一栋带四格窗的楼和右侧括弧。 */
export function JikeTownIcon({ size = 24, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-preview-icon="jike-town" {...rest}>
      <path d="M5.2 4.9 14.8 3.4v16.2H5.2Z" />
      <path d="M8.2 7h1.6v1.8H8.2Zm3.2 0h1.6v1.8h-1.6Zm-3.2 3.6h1.6v1.8H8.2Zm3.2 0h1.6v1.8h-1.6Z" fill="currentColor" stroke="none" />
      <path d="M17.8 8.3c1.3 1.5 1.3 4.6 0 6.2" />
    </svg>
  )
}

/** 即刻底栏“动态”当前页：实心单人剪影，右侧两段弧线表示第二个人。 */
export function JikeTimelineIcon({ size = 24, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-preview-icon="jike-timeline" {...rest}>
      <circle cx="10.4" cy="7.1" r="4.3" />
      <path d="M2.8 19.7c0-3.5 3.3-6.2 7.6-6.2s7.6 2.7 7.6 6.2c0 .6-.5 1.1-1.1 1.1H3.9c-.6 0-1.1-.5-1.1-1.1Z" />
      <path d="M17.3 5.3c1.4.9 2.3 2.4 2.3 4.1 0 1.8-.9 3.3-2.3 4.2" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M16.9 14.1c2 .9 3.4 2.7 3.4 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

/** 即刻底栏“通知”：线框圆气泡，左下角带尖尾，不是实心。 */
export function JikeNoticeIcon({ size = 24, ...rest }: PlatformIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-preview-icon="jike-notice" {...rest}>
      <path d="M12.3 3.2a8.1 8.1 0 0 1 0 16.2c-.9 0-1.8-.1-2.6-.4L5.2 20.6c-.4.2-.8-.2-.7-.6l1.2-3.3a8.1 8.1 0 0 1 6.6-13.5Z" />
    </svg>
  )
}
