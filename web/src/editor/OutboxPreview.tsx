import type { ComponentType, MouseEvent, ReactNode } from 'react'
import { BadgeCheck, BarChart3, Bell, Bookmark, Camera, ChevronDown, ChevronLeft, ChevronRight, Hash, Headphones, Heart, Home, Image as ImageIcon, Mail, Maximize2, Menu, MessageCircle, MessageCircleMore, MoreHorizontal, PencilLine, Plus, Repeat2, Search, Send, Settings, Share, SquarePen, Star, ThumbsUp, Tv, UserRound } from 'lucide-react'
import { ChannelMark } from '../components/channelMark.tsx'
import { HEAD_TITLE, PREVIEW_ROLE } from '../../../src/core/preview.ts'
import { renderPreviewText } from '../../../src/core/blocks.ts'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { hasPublishField, platformContent, type PreviewScene } from '../../../src/core/platformContent.ts'
import { ImageCarousel, FeedCover, PreviewAuthor, PreviewAvatar, PreviewTopics, type ImageSelection, type PreviewImage } from './PostPreview.tsx'
import { useCopy, getLocale } from '../lib/locale.tsx'
import { publishedTimeLabel } from '../lib/activityView.ts'
import type { PostSegment } from '../../../src/core/postSegments.ts'
import { PreviewSceneContent, previewOpenClick, usePreviewScene } from './PreviewScenes.tsx'
import { previewHandle, usePreviewIdentity } from './usePreviewIdentity.ts'
import { PreviewActionButton, PreviewCommentEntry, PreviewFollowButton, type PreviewActionKind, type PreviewFeedbackKind } from './PreviewControls.tsx'
import { BoxShareIcon, ChannelsCommentIcon, ChannelsHeartIcon, ChannelsShareIcon, ChannelsThumbIcon, CurvedShareIcon, JikeNoticeIcon, JikeTimelineIcon, JikeTownIcon, WeiboLikeIcon, XHomeIcon } from './previewPlatformIcons.tsx'

function GrokIcon({ size = 23 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d="M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815" /></svg>
}

/** 小红书评论气泡是两点的圆气泡，Lucide 只有三点版本，这里单独绘制。 */
function XhsCommentIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="2 2 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      <circle cx="8.8" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="15.2" cy="12" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  )
}

const DETAIL_TIME_FORMATS: Record<string, 'calendar' | 'longCalendar' | 'datetime' | 'relative'> = {
  x: 'datetime', bluesky: 'datetime', mastodon: 'relative', jike: 'longCalendar',
}

type ActionIcon = ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }>
type SocialAction = {
  icon: ActionIcon
  label: string
  kind?: PreviewActionKind
  feedback?: PreviewFeedbackKind
  fillActive?: boolean
}

export type OutboxPreviewProps = {
  line: string
  title: string
  body: string
  segments?: PostSegment[]
  topics: string[]
  images: PreviewImage[]
  imageSelection: ImageSelection
  onRevealImage: (index: number) => void
  noTitle: string
  emptyBody: string
  noteImagesLabel: string
  publishedAt?: string | null
}

function PostShell({ line, scene = 'detail', surface = true, className = '', onClick, children }: {
  line: string
  scene?: PreviewScene
  surface?: boolean
  className?: string
  onClick?: (event: MouseEvent<HTMLElement>) => void
  children: ReactNode
}) {
  const timeline = platformContent(line)?.shape === 'post'
  return <article className={`outbox-platform-preview platform-${line} is-${scene}${timeline ? ' is-timeline' : ''}${surface ? ' preview-surface-host' : ''} ${className}`.trim()} data-platform={line} data-preview-scene={scene} onClick={onClick}>
    {surface ? <span className="preview-surface-layer" data-preview-role={PREVIEW_ROLE.surface} aria-hidden="true" /> : null}
    {children}
  </article>
}

/** 各平台主操作行只放该入口真实存在的动作，不显示虚构计数。 */
function TimelineActions({ line }: { line: string }) {
  const copy = useCopy().platformPreview
  const groups: Record<string, SocialAction[]> = {
    x: [
      { icon: MessageCircle, label: copy.comments, feedback: 'comment' },
      { icon: Repeat2, label: copy.repost, feedback: 'repost' },
      { icon: Heart, label: copy.like, kind: 'like', fillActive: true },
      { icon: BarChart3, label: copy.views, feedback: 'preview' },
    ],
    weibo: [
      { icon: BoxShareIcon, label: copy.repost, feedback: 'repost' },
      { icon: MessageCircleMore, label: copy.comments, feedback: 'comment' },
      { icon: WeiboLikeIcon, label: copy.like, kind: 'like', fillActive: true },
    ],
    threads: [
      { icon: Heart, label: copy.like, kind: 'like', fillActive: true },
      { icon: MessageCircle, label: copy.comments, feedback: 'comment' },
      { icon: Repeat2, label: copy.repost, feedback: 'repost' },
      { icon: Send, label: copy.shareAction, feedback: 'share' },
    ],
    bluesky: [
      { icon: MessageCircle, label: copy.comments, feedback: 'comment' },
      { icon: Repeat2, label: copy.repost, feedback: 'repost' },
      { icon: Heart, label: copy.like, kind: 'like', fillActive: true },
    ],
    mastodon: [
      { icon: MessageCircle, label: copy.comments, feedback: 'comment' },
      { icon: Repeat2, label: copy.repost, feedback: 'repost' },
      { icon: Star, label: copy.like, kind: 'like', fillActive: true },
    ],
    jike: [
      { icon: ThumbsUp, label: copy.like, kind: 'like', fillActive: true },
      { icon: MessageCircle, label: copy.comments, feedback: 'comment' },
      { icon: BoxShareIcon, label: copy.repost, feedback: 'repost' },
    ],
  }
  const items = groups[line]
  const trailing: SocialAction[] = line === 'x'
    ? [{ icon: Bookmark, label: copy.save, kind: 'save', fillActive: true }, { icon: Share, label: copy.shareAction, feedback: 'share' }]
    : line === 'bluesky' || line === 'mastodon'
      ? [{ icon: Bookmark, label: copy.save, kind: 'save', fillActive: true }, { icon: CurvedShareIcon, label: copy.shareAction, feedback: 'share' }, { icon: MoreHorizontal, label: copy.more, feedback: 'preview' }]
      : line === 'jike'
        ? [{ icon: MoreHorizontal, label: copy.more, feedback: 'preview' }]
        : []
  if (!items) return null
  return <SocialActionRows line={line} items={items} trailing={trailing} />
}

function SocialActionRows({ line, items, trailing }: {
  line: string
  items: SocialAction[]
  trailing: SocialAction[]
}) {
  const copy = useCopy().platformPreview
  const renderAction = (action: SocialAction) => {
    const { icon: Icon, label, kind, feedback, fillActive } = action
    return (
      <PreviewActionButton
        key={label}
        className="social-action"
        label={label}
        icon={<Icon size={19} aria-hidden />}
        action={`${line}-${label}`}
        kind={kind}
        feedback={feedback}
        fillActive={fillActive}
      />
    )
  }
  return (
    <div className={`social-actions social-actions-${line}`} aria-label={copy.actions}>
      <span className="social-action-group">{items.map(renderAction)}</span>
      {trailing.length ? <span className="social-action-group social-action-trailing">{trailing.map(renderAction)}</span> : null}
    </div>
  )
}

function SocialNativeNav({ line, detail, onBack, accountName, avatarUrl }: { line: string; detail: boolean; onBack: () => void; accountName?: string; avatarUrl?: string }) {
  const allCopy = useCopy()
  const copy = allCopy.platformPreview
  const channelName = allCopy.channel[line as keyof typeof allCopy.channel]
  if (detail) {
    const detailTitle = line === 'x' ? copy.xPost : line === 'threads' ? copy.threadDetail : line === 'bluesky' ? copy.detail : line === 'weibo' ? copy.weiboDetailTitle : line === 'jike' ? copy.jikeDetailTitle : line === 'mastodon' && accountName ? copy.mastodonPostFrom(accountName) : line === 'mastodon' ? copy.detail : channelName
    const backLabel = line === 'mastodon' ? copy.tabHome : copy.backToFeed
    return <header className={`social-native-nav${line === 'threads' ? ' threads-detail-nav' : ''}`}>
      <PreviewActionButton className="social-back" label={backLabel} icon={<ChevronLeft size={21} aria-hidden />} action={`${line}-back`} onActivate={onBack} showLabel={line === 'mastodon'} />
      <strong>{detailTitle}</strong>
      <span className="social-nav-actions">
        {line === 'weibo' ? <PreviewActionButton className="weibo-listen" label={copy.weiboListen} icon={<Headphones size={20} aria-hidden />} action="weibo-listen" feedback="preview" /> : null}
        {line === 'threads' ? <PreviewActionButton label={copy.xNotifications} icon={<Bell size={20} aria-hidden />} action="threads-notifications" feedback="preview" /> : null}
        {line === 'x' ? <PreviewActionButton className="x-grok-explain" label={copy.xGrokExplain} icon={<GrokIcon size={20} />} action="x-grok-explain" feedback="preview" /> : line === 'mastodon' ? <PreviewActionButton className="mastodon-detail-share" label={copy.shareAction} icon={<CurvedShareIcon size={20} />} action="mastodon-detail-share" feedback="share" /> : line === 'jike' ? null : <PreviewActionButton className="social-more" label={copy.more} icon={<MoreHorizontal size={20} aria-hidden />} action={`${line}-nav-more`} feedback="preview" />}
      </span>
    </header>
  }
  if (line === 'bluesky' && !detail) {
    return <div className="bluesky-feed-header">
      <header className="social-native-nav bluesky-app-nav">
        <PreviewActionButton label={copy.more} icon={<Menu size={22} aria-hidden />} action="bluesky-feed-menu" feedback="preview" />
        <ChannelMark channel="bluesky" />
        <PreviewActionButton label={copy.blueskyFeeds} icon={<Hash size={21} aria-hidden />} action="bluesky-feed-feeds" feedback="preview" />
      </header>
      <nav className="social-native-nav social-feed-tabs social-feed-tabs-bluesky">
        {[copy.discover, copy.following].map((label) => <PreviewActionButton key={label} label={label} action={`bluesky-feed-${label}`} active={label === copy.discover} feedback="preview" />)}
      </nav>
    </div>
  }
  if (line === 'weibo' || line === 'x') {
    const tabs = line === 'x' ? [copy.forYou, copy.xFollowing] : [copy.channelRecommend, copy.following]
    const current = line === 'x' ? copy.forYou : copy.channelRecommend
    const publish = <PreviewActionButton className={line === 'weibo' ? 'weibo-feed-compose' : undefined} label={line === 'x' ? copy.xAddTab : copy.publish} icon={<Plus size={21} aria-hidden />} action={`${line}-feed-${line === 'x' ? 'add-tab' : 'compose'}`} feedback="preview" />
    return <div className={`${line}-feed-header`}>
      {line === 'x' ? <header className="social-native-nav x-app-nav">
        <PreviewAuthor name={accountName} avatarUrl={avatarUrl} avatarOnly />
        <ChannelMark channel="x" />
        <PreviewActionButton className="x-upgrade" label={copy.xUpgrade} icon={<BadgeCheck size={15} aria-hidden />} action="x-upgrade" feedback="preview" showLabel />
      </header> : null}
      <nav className={`social-native-nav social-feed-tabs social-feed-tabs-${line}`}>
        {line === 'weibo' ? <PreviewActionButton className="weibo-super-topic" label={copy.weiboSuperTopic} action="weibo-super-topic" feedback="preview" showLabel /> : null}
        <span className={`${line}-feed-channels`}>{tabs.map((label) => <PreviewActionButton key={label} label={label} icon={line === 'x' && label === copy.forYou ? <ChevronDown size={16} aria-hidden /> : undefined} action={`${line}-feed-${label}`} active={label === current} feedback="preview" showLabel />)}</span>
        {publish}
      </nav>
    </div>
  }
  if (line === 'threads') {
    return <header className="social-native-nav social-feed-title threads-feed-nav">
      <PreviewActionButton label={copy.more} icon={<Menu size={21} aria-hidden />} action="threads-feed-menu" feedback="preview" />
      <ChannelMark channel="threads" />
      <PreviewActionButton label={copy.search} icon={<Search size={21} aria-hidden />} action="threads-feed-search" feedback="preview" />
    </header>
  }
  if (line === 'jike') {
    return <div className="jike-feed-header">
      <header className="social-native-nav jike-feed-nav">
        <PreviewActionButton label={copy.jikeCamera} icon={<Camera size={22} aria-hidden />} action="jike-camera" feedback="preview" />
        <strong>{copy.jikeTimeline}</strong>
        <span aria-hidden />
      </header>
      <div className="jike-story-row">
        <PreviewActionButton
          className="jike-story"
          label={copy.jikeStory}
          action="jike-story-camera"
          feedback="preview"
          showLabel
        >
          <span className="jike-story-avatar">
            <PreviewAvatar name={accountName} avatarUrl={avatarUrl} />
            <span className="jike-story-camera" aria-hidden><Camera size={12} /></span>
          </span>
        </PreviewActionButton>
      </div>
    </div>
  }
  if (line === 'mastodon') {
    return <header className="social-native-nav mastodon-feed-nav">
      <PreviewActionButton label={copy.settings} icon={<Settings size={21} aria-hidden />} action="mastodon-feed-settings" feedback="preview" />
      <strong>{channelName}</strong>
      <PreviewActionButton label={copy.publish} icon={<SquarePen size={20} aria-hidden />} action="mastodon-feed-compose" feedback="preview" />
    </header>
  }
  return <header className="social-native-nav social-feed-title"><strong>{channelName}</strong></header>
}

function ThreadsMainTabs() {
  const copy = useCopy().platformPreview
  const tabs = [
    { label: copy.tabHome, icon: Home, current: true },
    { label: copy.threadsNavTwo, icon: Send, current: false },
    { label: copy.publish, icon: Plus, current: false },
    { label: copy.threadsNavActivity, icon: Heart, current: false },
    { label: copy.threadsNavLikes, icon: UserRound, current: false },
  ]
  return <nav className="threads-main-tabs preview-main-tabs" aria-label={copy.actions}>
    {tabs.map(({ label, icon: Icon, current }) => <PreviewActionButton key={label} label={label} icon={<Icon size={22} aria-hidden />} action={`threads-main-${label}`} active={current} feedback="preview" showLabel={false} />)}
  </nav>
}

function XMainTabs() {
  const copy = useCopy().platformPreview
  const tabs = [
    { label: copy.xHome, icon: XHomeIcon, current: true },
    { label: copy.xExplore, icon: Search, current: false },
    { label: copy.xGrok, icon: GrokIcon, current: false },
    { label: copy.xNotifications, icon: Bell, current: false },
    { label: copy.xMessages, icon: MessageCircle, current: false },
  ]
  return <nav className="x-main-tabs preview-main-tabs" aria-label={copy.actions}>
    {tabs.map(({ label, icon: Icon, current }) => <PreviewActionButton key={label} label={label} icon={<Icon size={23} aria-hidden />} action={`x-main-${label}`} active={current} feedback="preview" />)}
  </nav>
}

function JikeMainTabs() {
  const copy = useCopy().platformPreview
  const tabs = [
    { label: copy.jikeTimeline, icon: JikeTimelineIcon, current: true },
    { label: copy.discover, icon: Search, current: false },
    { label: copy.jikeTown, icon: JikeTownIcon, current: false },
    { label: copy.xNotifications, icon: JikeNoticeIcon, current: false },
    { label: copy.tabMe, icon: UserRound, current: false },
  ]
  return <nav className="jike-main-tabs preview-main-tabs" aria-label={copy.actions}>
    {tabs.map(({ label, icon: Icon, current }) => <PreviewActionButton key={label} label={label} icon={<Icon size={22} aria-hidden />} action={`jike-main-${label}`} active={current} feedback="preview" showLabel />)}
  </nav>
}

function XhsFeedTabs({ location }: { location?: string }) {
  const copy = useCopy().platformPreview
  const channels = [copy.following, copy.discover, ...(location ? [location] : [])]
  return (
    <nav className="note-feed-tabs" aria-label={copy.homeAll}>
      <PreviewActionButton className="note-feed-menu" label={copy.xhsMenu} icon={<Menu size={23} aria-hidden />} action="xhs-menu" feedback="preview" />
      <span className="note-feed-channels">
        {channels.map((label) => (
          <PreviewActionButton key={label} label={label} action={`xhs-feed-${label}`} active={label === copy.discover} feedback="preview" />
        ))}
      </span>
      <PreviewActionButton className="note-feed-search" label={copy.search} icon={<Search size={22} aria-hidden />} action="xhs-search" feedback="preview" />
    </nav>
  )
}

function WechatPicFeedTabs() {
  const copy = useCopy().platformPreview
  return <>
    <header className="wechat-pic-feed-nav">
      <PreviewActionButton label={copy.backToMessages} icon={<ChevronLeft size={22} aria-hidden />} action="wxp-feed-back" feedback="preview" />
      <strong>{copy.serviceAccounts}</strong>
      <span>
        <PreviewActionButton label={copy.search} icon={<Search size={20} aria-hidden />} action="wxp-feed-search" feedback="preview" />
        <PreviewActionButton label={copy.accountCenter} icon={<UserRound size={20} aria-hidden />} action="wxp-feed-account" feedback="preview" />
      </span>
    </header>
    <PreviewActionButton className="wechat-pic-notice" label={copy.xNotifications} icon={<ChevronRight size={18} aria-hidden />} action="wxp-feed-notifications" feedback="preview" showLabel />
    <nav className="wechat-pic-feed-tabs" aria-label={copy.homeAll}>
      <strong>{copy.wechatPicFeed}</strong>
      <span>
        {[copy.channelRecommend, copy.following].map((label) => <PreviewActionButton key={label} label={label} action={`wxp-feed-${label}`} active={label === copy.channelRecommend} feedback="preview" />)}
      </span>
    </nav>
  </>
}

function XhsMainTabs() {
  const copy = useCopy().platformPreview
  return <nav className="xhs-main-tabs preview-main-tabs">
    <PreviewActionButton label={copy.tabHome} action="xhs-main-home" active feedback="preview" />
    <PreviewActionButton label={copy.xhsMarket} action="xhs-main-market" feedback="preview" />
    <PreviewActionButton className="xhs-main-plus" label={copy.xhsPublish} icon={<Plus size={24} aria-hidden />} action="xhs-publish" feedback="preview" />
    <PreviewActionButton label={copy.tabMessages} action="xhs-main-messages" feedback="preview" />
    <PreviewActionButton label={copy.tabMe} action="xhs-main-me" feedback="preview" />
  </nav>
}

/** 短帖与图片稿的详情、发现页和列表。不同入口只组合真实出现的内容，不复制整份编辑表单。 */
export function OutboxPreview(props: OutboxPreviewProps) {
  const { line, title, body, topics, images, imageSelection, onRevealImage, publishedAt } = props
  const allCopy = useCopy()
  const hasSegments = hasPublishField(line, 'segments')
  const { scene, setScene } = usePreviewScene()
  const changeScene = (next: PreviewScene) => {
    if (next === scene) return
    imageSelection.setIndex(0)
    setScene(next)
  }
  const openDetail = () => changeScene('detail')
  const openDetailClick = previewOpenClick(openDetail)
  const identity = usePreviewIdentity(line)
  const accountName = identity?.name
  const avatarUrl = identity?.avatarUrl
  const isDetail = scene === 'detail'
  const timeFormat = isDetail ? DETAIL_TIME_FORMATS[line] ?? 'calendar' : 'relative'
  const time = publishedTimeLabel(publishedAt, timeFormat, allCopy, getLocale())
  const bodyHtml = renderPreviewText(body || props.emptyBody, FIELD_ANCHOR.body)
  const titleNode = <h2 data-preview={HEAD_TITLE} data-preview-role={PREVIEW_ROLE.title}>{title || props.noTitle}</h2>
  const bodyNode = <div className="outbox-preview-text" data-preview={FIELD_ANCHOR.body} dangerouslySetInnerHTML={{ __html: bodyHtml }} />
  const carousel = <ImageCarousel key={scene} images={images} selection={imageSelection} onRevealEditor={onRevealImage} onOpen={isDetail ? undefined : openDetail} label={props.noteImagesLabel} dots={line === 'wechat-pic' ? 'replace' : isDetail ? 'below' : undefined} />
  const timelineMedia = images.length > 0 ? (
    line === 'threads' ? carousel : (
      <div className={`post-image-grid count-${Math.min(images.length, 4)}`} data-preview={FIELD_ANCHOR.images}>
        {images.map((image, index) => (
          <button
            type="button"
            key={`${image.file}-${index}`}
            data-image-index={index}
            aria-label={`${props.noteImagesLabel} ${index + 1}`}
            onClick={() => { imageSelection.setIndex(index); onRevealImage(index); if (!isDetail) openDetail() }}
          >
            <img src={image.url} alt={`${props.noteImagesLabel} ${index + 1}`} draggable={false} />
          </button>
        ))}
      </div>
    )
  ) : null
  const imageIndex = new Map(images.map((image, index) => [image.file, index]))
  const orderedSegments: ReactNode[] = []
  if (hasSegments && props.segments) {
    let pendingImages: { index: number; url: string; file: string }[] = []
    const flushImages = (key: string) => {
      for (let start = 0; start < pendingImages.length; start += 4) {
        const batch = pendingImages.slice(start, start + 4)
        orderedSegments.push(
          <div className={`post-image-grid count-${batch.length}${line === 'jike' ? ' jike-image-grid' : ''}`} key={`${key}-${start}`} data-preview={FIELD_ANCHOR.images}>
            {batch.map((image) => (
              <button
                type="button"
                key={image.index}
                data-image-index={image.index}
                aria-label={`${props.noteImagesLabel} ${image.index + 1}`}
                data-preview={`${FIELD_ANCHOR.images}.${image.index}`}
                onClick={() => { imageSelection.setIndex(image.index); if (!isDetail) openDetail() }}
              >
                <img src={image.url} alt={image.file} draggable={false} />
              </button>
            ))}
          </div>,
        )
      }
      pendingImages = []
    }
    props.segments.forEach((segment, index) => {
      if (segment.type === 'image') {
        const sourceIndex = imageIndex.get(segment.file) ?? -1
        const source = images[sourceIndex]
        if (source) pendingImages.push({ index: sourceIndex, url: source.url, file: segment.file })
        return
      }
      flushImages(`images-${index}`)
      if (segment.type === 'text') {
        orderedSegments.push(<div key={`text-${index}`} className="outbox-preview-text" data-preview={FIELD_ANCHOR.body} dangerouslySetInnerHTML={{ __html: renderPreviewText(segment.text || props.emptyBody, FIELD_ANCHOR.body) }} />)
      } else {
        orderedSegments.push(<span key={`topic-${index}`} className="preview-topic" data-preview={FIELD_ANCHOR.topics}>#{segment.topic}</span>)
      }
    })
    flushImages('images-end')
  }
  const isTimeline = platformContent(line)?.shape === 'post'
  const timeBelowBody = isDetail && (line === 'x' || line === 'bluesky')
  const detailTime = timeBelowBody && time ? <div className="timeline-detail-meta"><time data-preview-role={PREVIEW_ROLE.meta}>{time}</time></div> : null

  if (platformContent(line)?.shape === 'note') {
    const isXhs = line === 'xiaohongshu'
    const feedImages = isXhs ? images.slice(0, 1) : images
    const feedCards = feedImages.length ? feedImages : [{ file: '', url: '' }]
    return (
      <section className="preview-stage">
        <PreviewSceneContent>
          <div className={!isDetail ? `note-screen${isXhs ? ' xhs-feed-screen' : ' wechat-pic-feed-screen'}` : 'note-screen'}>
            {isXhs && !isDetail ? <XhsFeedTabs location={identity?.location} /> : null}
            {!isXhs && !isDetail ? <WechatPicFeedTabs /> : null}
            <PostShell line={line} scene={scene} surface={isDetail}>
              {!isDetail ? <div className="note-feed-grid">
                {feedCards.map((image, index) => <article className={`note-feed-card preview-open${index === 0 ? ' preview-surface-host' : ''}`} key={image.file || 'empty'} onClick={openDetailClick}>
                  {index === 0 ? <span className="preview-surface-layer" data-preview-role={PREVIEW_ROLE.surface} aria-hidden="true" /> : null}
                  <FeedCover src={image.url} alt={title} anchor={`${FIELD_ANCHOR.images}.${index}`} />
                  <div className="note-preview-copy"><h2 data-preview={HEAD_TITLE} data-preview-role={PREVIEW_ROLE.title}>{title || props.noTitle}</h2>{!isXhs ? <PreviewAuthor name={accountName} avatarUrl={avatarUrl} previewRole={index === 0} /> : null}</div>
                  {isXhs ? <div className="note-feed-author"><PreviewAuthor name={accountName} avatarUrl={avatarUrl} previewRole={index === 0} /><PreviewActionButton className="note-feed-like" label={allCopy.platformPreview.like} icon={<Heart size={15} aria-hidden />} action={`xhs-feed-like-${index}`} kind="like" fillActive /></div> : null}
                </article>)}
              </div> : <>
                {isXhs ? (
                  <header className="note-detail-bar">
                    <PreviewActionButton className="note-back" label={allCopy.platformPreview.backToFeed} icon={<ChevronLeft size={34} strokeWidth={1.4} aria-hidden />} action="xhs-back" onActivate={() => changeScene('feed')} />
                    <PreviewAuthor name={accountName} avatarUrl={avatarUrl} previewRole />
                    <PreviewFollowButton className="note-follow" />
                    <PreviewActionButton
                      className="note-share"
                      label={allCopy.platformPreview.shareAction}
                      icon={<CurvedShareIcon size={24} strokeWidth={1.8} />}
                      action="xhs-share"
                      feedback="share"
                    />
                  </header>
                ) : (
                  <header className="wechat-pic-nav">
                    <PreviewActionButton className="wechat-pic-back" label={allCopy.platformPreview.backToFeed} icon={<ChevronLeft size={22} aria-hidden />} action="wxp-back" onActivate={() => changeScene('feed')} />
                    <PreviewActionButton className="wechat-pic-more" label={allCopy.platformPreview.more} icon={<MoreHorizontal size={20} aria-hidden />} action="wxp-nav-more" feedback="preview" />
                  </header>
                )}
                {carousel}
                <div className="note-preview-copy">
                  {titleNode}
                  {bodyNode}
                  {isXhs ? <PreviewTopics topics={topics} /> : null}
                </div>
                {isXhs ? (
                  <footer className="note-detail-actions preview-dock" aria-label={allCopy.platformPreview.actions}>
                    <span className="note-comment-input"><PencilLine size={24} strokeWidth={1.8} aria-hidden /><PreviewCommentEntry /></span>
                    <PreviewActionButton label={allCopy.platformPreview.like} icon={<Heart size={28} strokeWidth={1.7} aria-hidden />} action="xhs-like" kind="like" fillActive />
                    <PreviewActionButton label={allCopy.platformPreview.save} icon={<Star size={28} strokeWidth={1.7} aria-hidden />} action="xhs-save" kind="save" fillActive />
                    <PreviewActionButton label={allCopy.platformPreview.comments} icon={<XhsCommentIcon size={28} />} action="xhs-comments" feedback="comment" />
                  </footer>
                ) : (
                  <footer className="wechat-pic-actions preview-dock" aria-label={allCopy.platformPreview.actions}>
                    <div className="wechat-pic-account">
                      <PreviewAuthor name={accountName} avatarUrl={avatarUrl} previewRole />
                      <PreviewFollowButton className="wechat-pic-follow" labels={{ follow: `+${allCopy.platformPreview.follow}` }} />
                    </div>
                    <div className="wechat-pic-action-group">
                      <PreviewActionButton label={allCopy.platformPreview.like} icon={<ChannelsThumbIcon />} action="wxp-like" kind="like" fillActive />
                      <PreviewActionButton label={allCopy.platformPreview.shareAction} icon={<ChannelsShareIcon />} action="wxp-share" feedback="share" />
                      <PreviewActionButton label={allCopy.platformPreview.love} icon={<ChannelsHeartIcon />} action="wxp-love" kind="love" fillActive />
                      <PreviewActionButton label={allCopy.platformPreview.comments} icon={<ChannelsCommentIcon />} action="wxp-comments" feedback="comment" />
                    </div>
                  </footer>
                )}
              </>}
            </PostShell>
            {isXhs && !isDetail ? <XhsMainTabs /> : null}
          </div>
        </PreviewSceneContent>
      </section>
    )
  }

  if (isTimeline) {
    const authorHandle = line === 'x' || line === 'bluesky' || line === 'mastodon' ? previewHandle(identity) : ''
    const authorTrailing = line === 'weibo'
      ? isDetail
        ? <PreviewFollowButton className="weibo-detail-follow" labels={{ follow: `+${allCopy.platformPreview.follow}` }} />
        : <>
          <PreviewFollowButton className="weibo-feed-follow" labels={{ follow: `+${allCopy.platformPreview.follow}` }} />
          <PreviewActionButton className="weibo-feed-more" label={allCopy.platformPreview.more} icon={<ChevronDown size={16} aria-hidden />} action="weibo-feed-more" feedback="preview" />
        </>
      : line === 'x'
        ? <>
          {isDetail ? <PreviewFollowButton className="x-detail-follow" /> : <PreviewActionButton className="x-author-grok" label={allCopy.platformPreview.xGrok} icon={<GrokIcon size={18} />} action="x-feed-grok" feedback="preview" />}
          <PreviewActionButton className="x-author-more" label={allCopy.platformPreview.more} icon={<MoreHorizontal size={18} aria-hidden />} action="x-author-more" feedback="preview" />
        </>
        : line === 'threads'
          ? isDetail
            ? <PreviewFollowButton className="threads-detail-follow" />
            : <PreviewActionButton className="threads-author-more" label={allCopy.platformPreview.more} icon={<MoreHorizontal size={18} aria-hidden />} action="threads-author-more" feedback="preview" />
          : undefined
    return (
      <section className="preview-stage">
        <PreviewSceneContent>
          <PostShell line={line} scene={scene} className={isDetail ? '' : 'preview-open'} onClick={isDetail ? undefined : openDetailClick}>
            <SocialNativeNav line={line} detail={isDetail} onBack={() => changeScene('feed')} accountName={identity?.placeholder ? undefined : accountName} avatarUrl={avatarUrl} />
            {line === 'threads' && !isDetail ? <div className="threads-compose-row">
              <PreviewAuthor name={accountName} avatarUrl={avatarUrl} avatarOnly />
              <PreviewActionButton className="threads-compose-prompt" label={allCopy.platformPreview.threadsPrompt} action="threads-compose-prompt" feedback="preview" showLabel />
            </div> : null}
            {isDetail && (line === 'bluesky' || line === 'mastodon') ? <header className="social-detail-author">
              <PreviewAuthor name={accountName} handle={authorHandle} avatarUrl={avatarUrl} time={line === 'mastodon' ? time : undefined} timeline={line === 'mastodon'} previewRole />
              {line === 'mastodon' ? <PreviewActionButton className="mastodon-author-more" label={allCopy.platformPreview.more} icon={<MoreHorizontal size={20} aria-hidden />} action="mastodon-author-more" feedback="preview" /> : null}
              {line === 'bluesky' ? <PreviewFollowButton className="bluesky-follow" /> : null}
            </header> : null}
            {!(isDetail && (line === 'bluesky' || line === 'mastodon')) ? <PreviewAuthor name={accountName} handle={authorHandle} avatarUrl={avatarUrl} time={timeBelowBody ? undefined : time} timeline trailing={line === 'jike' && isDetail ? <PreviewActionButton className="jike-author-more" label={allCopy.platformPreview.more} icon={<MoreHorizontal size={20} aria-hidden />} action="jike-author-more" feedback="preview" /> : authorTrailing} previewRole /> : null}
            <div className="preview-post-content" data-preview-role={PREVIEW_ROLE.body}>
              {hasSegments ? <div className="preview-segments">{orderedSegments}</div> : (
                <>
                  {bodyNode}
                  {timelineMedia}
                </>
              )}
            </div>
            {line === 'weibo' ? <footer className={`weibo-detail-dock${isDetail ? ' preview-dock' : ''}`}>
              <TimelineActions line={line} />
            </footer> : <TimelineActions line={line} />}
            {detailTime}
            {line === 'x' && isDetail ? <div className="x-reply-sort"><PreviewActionButton label={allCopy.platformPreview.xReplySort} icon={<ChevronDown size={18} aria-hidden />} action="x-reply-sort" feedback="preview" showLabel /><PreviewActionButton label={allCopy.platformPreview.xViewQuotes} icon={<ChevronRight size={18} aria-hidden />} action="x-view-quotes" feedback="preview" showLabel /></div> : null}
            {isDetail && line !== 'weibo' ? (
              <div className={`timeline-reply-entry${line === 'jike' ? ' preview-dock jike-detail-reply' : ''}`}>
                {line === 'x' ? <PreviewAvatar name={accountName} avatarUrl={avatarUrl} />
                  : line === 'jike' ? null : <MessageCircle size={17} aria-hidden />}
                <PreviewCommentEntry placeholder={line === 'jike' ? allCopy.platformPreview.jikeReplyTo(accountName ?? '') : line === 'x' ? allCopy.platformPreview.xReplyPlaceholder : allCopy.platformPreview.replyPlaceholder} />
                {line === 'jike' ? <PreviewActionButton className="jike-reply-send" label={allCopy.platformPreview.sendReply} action="jike-send-reply" feedback="comment" showLabel /> : null}
                {line === 'x' ? <span className="platform-x-reply-tools">
                  <PreviewActionButton label={allCopy.preview.image} icon={<ImageIcon size={24} aria-hidden />} action="x-reply-photo" feedback="preview" />
                  <PreviewActionButton label={allCopy.platformPreview.xReplyGif} icon={<span className="x-reply-gif" aria-hidden>GIF</span>} action="x-reply-gif" feedback="preview" />
                  <PreviewActionButton label={allCopy.platformPreview.xOpenEditor} icon={<Maximize2 size={24} aria-hidden />} action="x-reply-expand" feedback="preview" />
                </span> : null}
              </div>
            ) : null}
          </PostShell>
          {line === 'jike' && !isDetail ? <div className="jike-feed-dock">
            <PreviewActionButton className="jike-compose-fab" label={allCopy.platformPreview.publish} icon={<Plus size={25} aria-hidden />} action="jike-post-compose" feedback="preview" />
            <JikeMainTabs />
          </div> : null}
          {line === 'x' ? <div className="x-feed-dock">
            {!isDetail ? <PreviewActionButton className="x-compose-fab" label={allCopy.platformPreview.xPost} icon={<Plus size={25} aria-hidden />} action="x-post-compose" feedback="preview" /> : null}
            <XMainTabs />
          </div> : null}
          {line === 'threads' ? <ThreadsMainTabs /> : null}
          {line === 'weibo' && !isDetail ? <nav className="weibo-main-tabs preview-main-tabs" aria-label={allCopy.platformPreview.actions}>
            {[
              { label: allCopy.platformPreview.tabHome, icon: Home, current: true },
              { label: allCopy.platformPreview.weiboVideo, icon: Tv, current: false },
              { label: allCopy.platformPreview.weiboDiscover, icon: Search, current: false },
              { label: allCopy.platformPreview.tabMessages, icon: Mail, current: false },
              { label: allCopy.platformPreview.tabMe, icon: UserRound, current: false },
            ].map(({ label, icon: Icon, current }) => <PreviewActionButton key={label} label={label} icon={<Icon size={22} aria-hidden />} action={`weibo-main-${label}`} active={current} feedback="preview" showLabel />)}
          </nav> : null}
        </PreviewSceneContent>
      </section>
    )
  }

  return null
}
