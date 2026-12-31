import { memo, useLayoutEffect, useState } from 'react'
import { HEAD_COVER, HEAD_DIGEST, HEAD_TITLE, PREVIEW_ROLE } from '../../../src/core/preview.ts'
import type { PreviewScene } from '../../../src/core/platformContent.ts'
import { useCopy } from '../lib/locale.tsx'
import { PreviewPane } from '../components/PreviewToggle.tsx'
import { ZoomImg } from '../components/ImageLightbox.tsx'
import { paintPreviewSelection, previewHitFromTarget, previewHits } from './previewSync.ts'
import { PreviewSceneContent, previewOpenClick, usePreviewScene } from './PreviewScenes.tsx'
import { PreviewArticle, type PreviewBodyBlock } from './PreviewArticle.tsx'
import { calendarDay } from '../lib/labels.ts'
import { getLocale } from '../lib/locale.tsx'
import { publishedTimeLabel } from '../lib/activityView.ts'
import { previewProfileBio, usePreviewIdentity } from './usePreviewIdentity.ts'
import { handlePreviewCodeClick } from './previewCode.ts'
import { BookOpen } from 'lucide-react'
import { PreviewAuthor, PreviewAvatar } from './PostPreview.tsx'
import { PreviewActionButton, PreviewFollowButton } from './PreviewControls.tsx'
import { ChevronLeft, Headphones, MoreHorizontal, Search, UserRound } from 'lucide-react'
import { ChannelsHeartIcon, ChannelsShareIcon, ChannelsThumbIcon } from './previewPlatformIcons.tsx'

function WechatNavActions({ scene }: { scene: PreviewScene }) {
  const copy = useCopy().platformPreview
  return <span className="wechat-nav-actions">
    {scene !== 'body' ? <PreviewActionButton label={copy.search} icon={<Search size={18} aria-hidden />} action="wechat-search" feedback="preview" /> : null}
    {scene === 'messages' ? <>
      <PreviewActionButton label={copy.listenBooks} icon={<Headphones size={18} aria-hidden />} action="wechat-listen-books" feedback="preview" />
      <PreviewActionButton label={copy.accountCenter} icon={<UserRound size={18} aria-hidden />} action="wechat-account-center" feedback="preview" />
    </> : <PreviewActionButton label={copy.more} icon={<MoreHorizontal size={19} aria-hidden />} action="wechat-more" feedback="preview" />}
  </span>
}

export const ReaderPreview = memo(function ReaderPreview({
  title,
  digest,
  sourceUrl,
  coverUrl,
  coverWidth,
  coverHeight,
  bodyBlocks,
  publishedAt,
  paneRef,
  focus,
  flash,
  onPick,
}: {
  title: string
  digest: string
  sourceUrl: string
  coverUrl: string
  coverWidth?: number
  coverHeight?: number
  bodyBlocks: readonly PreviewBodyBlock[]
  publishedAt?: string | null
  paneRef: React.RefObject<HTMLDivElement | null>
  focus: string
  flash: { anchor: string; token: number }
  onPick: (anchor: string, hit?: HTMLElement | null) => void
}) {
  const copy = useCopy()
  const identity = usePreviewIdentity('wechat')
  const accountName = identity?.name || ''
  const profileBio = previewProfileBio(identity)
  const profileTitle = identity && !identity.placeholder ? identity.title ?? '' : ''
  const profileLocation = identity && !identity.placeholder ? identity.location ?? '' : ''
  const publishedDate = publishedAt ? calendarDay(publishedAt) : ''
  const messageTime = publishedAt ? publishedTimeLabel(publishedAt, 'relative', copy, getLocale()) : undefined
  const homeDate = publishedDate ? new Intl.DateTimeFormat(getLocale() === 'en' ? 'en-US' : 'zh-CN', { month: 'long', day: 'numeric' }).format(new Date(`${publishedDate}T12:00:00`)) : ''
  return <PreviewPane
    paneRef={paneRef}
    onClick={(e) => {
      if (handlePreviewCodeClick(e.target, copy.codeChrome)) {
        e.preventDefault()
        return
      }
      if (e.detail > 1) return
      const hit = previewHitFromTarget(e.target)
      const anchor = hit?.getAttribute('data-preview') ?? ''
      if (anchor) onPick(anchor, hit)
    }}
  >
    <ReaderScene
      title={title}
      digest={digest}
      sourceUrl={sourceUrl}
      coverUrl={coverUrl}
      coverWidth={coverWidth}
      coverHeight={coverHeight}
      bodyBlocks={bodyBlocks}
      accountName={accountName}
      identityAvatar={identity?.avatarUrl}
      profileBio={profileBio}
      profileTitle={profileTitle}
      profileLocation={profileLocation}
      publishedDate={publishedDate}
      messageTime={messageTime}
      homeDate={homeDate}
      paneRef={paneRef}
      focus={focus}
      flash={flash}
    />
  </PreviewPane>
})

function ReaderScene({
  title,
  digest,
  sourceUrl,
  coverUrl,
  coverWidth,
  coverHeight,
  bodyBlocks,
  accountName,
  identityAvatar,
  profileBio,
  profileTitle,
  profileLocation,
  publishedDate,
  messageTime,
  homeDate,
  paneRef,
  focus,
  flash,
}: {
  title: string
  digest: string
  sourceUrl: string
  coverUrl: string
  coverWidth?: number
  coverHeight?: number
  bodyBlocks: readonly PreviewBodyBlock[]
  accountName: string
  identityAvatar?: string
  profileBio: string
  profileTitle: string
  profileLocation: string
  publishedDate: string
  messageTime?: string
  homeDate: string
  paneRef: React.RefObject<HTMLDivElement | null>
  focus: string
  flash: { anchor: string; token: number }
}) {
  const copy = useCopy()
  const { scene, setScene } = usePreviewScene()
  const navTitle = scene === 'messages' || scene === 'home' ? copy.platformPreview.wechatMessagesTitle : ''
  const [homeTab, setHomeTab] = useState<'all' | 'articles'>('all')
  const openBody = () => setScene('body')
  const openBodyClick = previewOpenClick(openBody)
  useLayoutEffect(() => {
    const root = paneRef.current
    if (!root) return
    const saved = flash.anchor ? previewHits(root, flash.anchor) : []
    for (const el of saved) el.classList.add('just-saved')
    const edit = root.closest('.panes')?.querySelector('.pane-doc')
    // data-focused 与聚焦外框统一由 paintPreviewSelection 维护，避免这里再查一遍并先加后删。
    paintPreviewSelection(root, edit instanceof HTMLElement ? edit : null, focus)
    return () => {
      for (const el of saved) el.classList.remove('just-saved')
    }
  }, [focus, flash, bodyBlocks, title, digest, coverUrl, paneRef, scene])
  return (
      <PreviewSceneContent>
      {scene !== 'share' ? <header className="wechat-native-nav">
        <PreviewActionButton className="wechat-nav-back" label={scene === 'messages' ? copy.platformPreview.backToChats : copy.platformPreview.backToMessages} icon={<ChevronLeft size={23} aria-hidden />} action="wechat-back" feedback={scene === 'messages' ? 'preview' : undefined} onActivate={scene === 'messages' ? undefined : () => setScene('messages')} />
        {navTitle ? <strong>{navTitle}</strong> : <span aria-hidden />}
        <WechatNavActions scene={scene} />
      </header> : null}
      {scene === 'messages' ? (
        <section className="preview-stage feed-stack wechat-messages-scene">
          <article className="feed-card wechat-message-card preview-surface-host preview-open" data-platform="wechat" data-preview-scene="messages" onClick={openBodyClick}>
            <span className="preview-surface-layer" data-preview-role={PREVIEW_ROLE.surface} aria-hidden="true" />
            <div className="wechat-message-open">
            <PreviewAuthor name={accountName} avatarUrl={identityAvatar} time={messageTime} previewRole />
            {coverUrl ? <ZoomImg className="feed-cover" src={coverUrl} data-preview={HEAD_COVER} data-preview-role={PREVIEW_ROLE.cover} fetchPriority="high" decoding="async" width={coverWidth} height={coverHeight} /> : null}
            <button type="button" className="feed-card-title wechat-message-title" data-preview={HEAD_TITLE} data-preview-role={PREVIEW_ROLE.title} onClick={() => setScene('body')}>
              {title}
            </button>
            </div>
          </article>
        </section>
      ) : null}

      {scene === 'home' ? (
        <section className="preview-stage wechat-home-scene" data-platform="wechat" data-preview-scene="home">
          <header className="wechat-home-profile">
            <div className="wechat-home-identity">
              <PreviewAvatar name={accountName} avatarUrl={identityAvatar} previewRole />
              <div className="wechat-home-meta">
                <span className="preview-author-name" data-preview-role={PREVIEW_ROLE.author}>{accountName}</span>
                {profileTitle ? <span className="wechat-home-job">{profileTitle}</span> : null}
                {profileLocation ? <span className="wechat-home-region">{profileLocation}</span> : null}
              </div>
            </div>
            {profileBio ? <p className="wechat-home-bio" data-preview-role={PREVIEW_ROLE.meta}>{profileBio}</p> : null}
            <div className="wechat-home-actions">
              <PreviewFollowButton className="wechat-home-follow" />
              <PreviewActionButton className="wechat-home-message" label={copy.platformPreview.privateMessage} action="wechat-home-message" feedback="preview" showLabel />
            </div>
            <nav className="home-feed-tabs">
              <PreviewActionButton label={copy.platformPreview.homeAll} action="wechat-home-all" active={homeTab === 'all'} onActivate={() => setHomeTab('all')} />
              <PreviewActionButton label={copy.platformPreview.wechatPicFeed} action="wechat-home-pictures" feedback="preview" />
              <PreviewActionButton label={copy.platformPreview.homeArticles} action="wechat-home-articles" active={homeTab === 'articles'} onActivate={() => setHomeTab('articles')} />
            </nav>
          </header>
          <div className="home-card wechat-home-card preview-surface-host preview-open" onClick={openBodyClick}>
            <span className="preview-surface-layer" data-preview-role={PREVIEW_ROLE.surface} aria-hidden="true" />
            {homeDate ? <time className="home-row-date" data-preview-role={PREVIEW_ROLE.meta}>{homeDate}</time> : null}
            {homeTab === 'all' && coverUrl ? <ZoomImg className="home-hero-cover" src={coverUrl} data-preview={HEAD_COVER} data-preview-role={PREVIEW_ROLE.cover} fetchPriority="high" decoding="async" width={coverWidth} height={coverHeight} /> : null}
            <div className="home-hero-copy">
              <button type="button" className="home-row-title" data-preview={HEAD_TITLE} data-preview-role={PREVIEW_ROLE.title} onClick={() => setScene('body')}>
                {title}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {scene === 'body' ? (
        <section className="preview-stage wechat-article-scene preview-surface-host" data-platform="wechat" data-preview-scene="body">
          <span className="preview-surface-layer" data-preview-role={PREVIEW_ROLE.surface} aria-hidden="true" />
          <PreviewArticle
            title={title}
            cover={coverUrl ? <ZoomImg className="phone-cover" src={coverUrl} data-preview={HEAD_COVER} data-preview-role={PREVIEW_ROLE.cover} fetchPriority="high" decoding="async" width={coverWidth} height={coverHeight} /> : undefined}
            meta={accountName || publishedDate ? <span className="wechat-article-meta">
              {accountName ? <strong data-preview-role={PREVIEW_ROLE.author}>{accountName}</strong> : null}
              {publishedDate ? <time data-preview-role={PREVIEW_ROLE.meta}>{publishedDate}</time> : null}
            </span> : undefined}
            bodyBlocks={bodyBlocks}
            sourceUrl={sourceUrl}
            sourceLabel={copy.preview.readOriginal}
          />
          <footer className="wechat-article-actions preview-dock">
            <PreviewAuthor name={accountName || copy.channel.wechat} avatarUrl={identityAvatar} />
            <span className="wechat-article-action-group">
              <PreviewActionButton label={copy.platformPreview.like} icon={<ChannelsThumbIcon />} action="wechat-like" kind="like" fillActive />
              <PreviewActionButton label={copy.platformPreview.shareAction} icon={<ChannelsShareIcon />} action="wechat-share" feedback="share" />
              <PreviewActionButton label={copy.platformPreview.wow} icon={<ChannelsHeartIcon />} action="wechat-wow" kind="love" fillActive />
            </span>
          </footer>
        </section>
      ) : null}

      {scene === 'share' ? (
        <section className="preview-stage">
          <div className="share-card preview-surface-host preview-open" data-platform="wechat" data-preview-scene="share" onClick={openBodyClick}>
            <span className="preview-surface-layer" data-preview-role={PREVIEW_ROLE.surface} aria-hidden="true" />
            <p className="share-title" data-preview={HEAD_TITLE} data-preview-role={PREVIEW_ROLE.title}>
              {title}
            </p>
            {digest ? <p className="share-digest" data-preview={HEAD_DIGEST} data-preview-role={PREVIEW_ROLE.digest}>{digest}</p> : null}
            {coverUrl ? <ZoomImg className="share-thumb" src={coverUrl} data-preview={HEAD_COVER} data-preview-role={PREVIEW_ROLE.cover} fetchPriority="high" decoding="async" width={coverWidth} height={coverHeight} /> : null}
            {accountName ? <p className="share-from"><BookOpen className="channel-mark wechat-share-glyph" data-channel="wechat" aria-hidden /><span data-preview-role={PREVIEW_ROLE.author}>{accountName}</span></p> : null}
          </div>
        </section>
      ) : null}
      </PreviewSceneContent>
  )
}
