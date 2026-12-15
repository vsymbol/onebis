import { useLayoutEffect, useState } from 'react'
import { HEAD_COVER, HEAD_DIGEST, HEAD_TITLE } from '../../../src/core/preview.ts'
import type { PreviewScene } from '../../../src/core/platformContent.ts'
import { useCopy } from '../lib/locale.tsx'
import { PreviewPane } from '../components/PreviewToggle.tsx'
import { ZoomImg } from '../components/ImageLightbox.tsx'
import { paintPreviewSelection, previewHitFromTarget, previewHits } from './previewSync.ts'
import { PreviewSceneContent, usePreviewScene } from './PreviewScenes.tsx'
import { PreviewArticle } from './PreviewArticle.tsx'
import { calendarDay } from '../lib/labels.ts'
import { getLocale } from '../lib/locale.tsx'
import { publishedTimeLabel } from '../lib/activityView.ts'
import { usePreviewIdentity } from './usePreviewIdentity.ts'
import { handlePreviewCodeClick } from './previewCode.ts'
import { BookOpen } from 'lucide-react'
import { PreviewAuthor } from './PostPreview.tsx'
import { PreviewActionButton, PreviewFollowButton } from './PreviewControls.tsx'
import { ChevronLeft, Headphones, Heart, MoreHorizontal, Search, Share2, ThumbsUp, UserRound } from 'lucide-react'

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

export function ReaderPreview({
  title,
  digest,
  sourceUrl,
  coverUrl,
  coverWidth,
  coverHeight,
  bodyHtml,
  publishedAt,
  paneRef,
  focus,
  flash,
  onZoom,
  onPick,
}: {
  title: string
  digest: string
  sourceUrl: string
  coverUrl: string
  coverWidth?: number
  coverHeight?: number
  bodyHtml: string
  publishedAt?: string | null
  paneRef: React.RefObject<HTMLDivElement | null>
  focus: string
  flash: { anchor: string; token: number }
  onZoom: (src: string) => void
  onPick: (anchor: string, hit?: HTMLElement | null) => void
}) {
  const copy = useCopy()
  const identity = usePreviewIdentity('wechat')
  const accountName = identity?.name || ''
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
    onDoubleClick={(e) => {
      const img = e.target
      if (!(img instanceof HTMLImageElement)) return
      e.preventDefault()
      const src = img.currentSrc || img.src
      if (src) onZoom(src)
    }}
  >
    <ReaderScene
      title={title}
      digest={digest}
      sourceUrl={sourceUrl}
      coverUrl={coverUrl}
      coverWidth={coverWidth}
      coverHeight={coverHeight}
      bodyHtml={bodyHtml}
      accountName={accountName}
      identityAvatar={identity?.avatarUrl}
      publishedDate={publishedDate}
      messageTime={messageTime}
      homeDate={homeDate}
      paneRef={paneRef}
      focus={focus}
      flash={flash}
      onZoom={onZoom}
    />
  </PreviewPane>
}

function ReaderScene({
  title,
  digest,
  sourceUrl,
  coverUrl,
  coverWidth,
  coverHeight,
  bodyHtml,
  accountName,
  identityAvatar,
  publishedDate,
  messageTime,
  homeDate,
  paneRef,
  focus,
  flash,
  onZoom,
}: {
  title: string
  digest: string
  sourceUrl: string
  coverUrl: string
  coverWidth?: number
  coverHeight?: number
  bodyHtml: string
  accountName: string
  identityAvatar?: string
  publishedDate: string
  messageTime?: string
  homeDate: string
  paneRef: React.RefObject<HTMLDivElement | null>
  focus: string
  flash: { anchor: string; token: number }
  onZoom: (src: string) => void
}) {
  const copy = useCopy()
  const { scene, setScene } = usePreviewScene()
  const navTitle = scene === 'messages' || scene === 'home' ? copy.platformPreview.wechatMessagesTitle : ''
  const [homeTab, setHomeTab] = useState<'all' | 'articles'>('all')
  useLayoutEffect(() => {
    const root = paneRef.current
    if (!root) return
    const focused = focus ? previewHits(root, focus) : []
    const saved = flash.anchor ? previewHits(root, flash.anchor) : []
    for (const el of focused) el.classList.add('is-focused')
    for (const el of saved) el.classList.add('just-saved')
    const edit = root.closest('.panes')?.querySelector('.pane-doc')
    paintPreviewSelection(root, edit instanceof HTMLElement ? edit : null, focus)
    return () => {
      for (const el of focused) el.classList.remove('is-focused')
      for (const el of saved) el.classList.remove('just-saved')
    }
  }, [focus, flash, bodyHtml, title, digest, coverUrl, paneRef, scene])
  return (
      <PreviewSceneContent>
      {scene !== 'share' ? <header className="wechat-native-nav">
        <PreviewActionButton className="wechat-nav-back" label={scene === 'messages' ? copy.platformPreview.backToChats : copy.platformPreview.backToMessages} icon={<ChevronLeft size={23} aria-hidden />} action="wechat-back" feedback={scene === 'messages' ? 'preview' : undefined} onActivate={scene === 'messages' ? undefined : () => setScene('messages')} />
        {navTitle ? <strong>{navTitle}</strong> : <span aria-hidden />}
        <WechatNavActions scene={scene} />
      </header> : null}
      {scene === 'messages' ? (
        <section className="preview-stage feed-stack wechat-messages-scene">
          <article className="feed-card wechat-message-card" data-platform="wechat" data-preview-scene="messages">
            <div className="wechat-message-open">
            <PreviewAuthor name={accountName} avatarUrl={identityAvatar} time={messageTime} />
            {coverUrl ? <ZoomImg className="feed-cover" src={coverUrl} data-preview={HEAD_COVER} fetchPriority="high" decoding="async" width={coverWidth} height={coverHeight} onZoom={onZoom} /> : null}
            <button type="button" className="feed-card-title wechat-message-title" data-preview={HEAD_TITLE} onClick={() => setScene('body')}>
              {title}
            </button>
            </div>
          </article>
        </section>
      ) : null}

      {scene === 'home' ? (
        <section className="preview-stage wechat-home-scene" data-platform="wechat" data-preview-scene="home">
          <header className="wechat-home-profile">
            <PreviewAuthor name={accountName} avatarUrl={identityAvatar} />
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
          <div className="home-card wechat-home-card">
            {homeDate ? <time className="home-row-date">{homeDate}</time> : null}
            {homeTab === 'all' && coverUrl ? <ZoomImg className="home-hero-cover" src={coverUrl} data-preview={HEAD_COVER} fetchPriority="high" decoding="async" width={coverWidth} height={coverHeight} onZoom={onZoom} /> : null}
            <div className="home-hero-copy">
              <button type="button" className="home-row-title" data-preview={HEAD_TITLE} onClick={() => setScene('body')}>
                {title}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {scene === 'body' ? (
        <section className="preview-stage wechat-article-scene">
          <PreviewArticle
            title={title}
            meta={accountName || publishedDate ? <span className="wechat-article-meta">
              {accountName ? <strong>{accountName}</strong> : null}
              {publishedDate ? <time>{publishedDate}</time> : null}
            </span> : undefined}
            bodyHtml={bodyHtml}
            sourceUrl={sourceUrl}
            sourceLabel={copy.preview.readOriginal}
          />
          <footer className="wechat-article-actions preview-dock">
            <PreviewAuthor name={accountName} avatarUrl={identityAvatar} />
            <span className="wechat-article-action-group">
              <PreviewActionButton label={copy.platformPreview.like} icon={<ThumbsUp size={21} aria-hidden />} action="wechat-like" fillActive />
              <PreviewActionButton label={copy.platformPreview.shareAction} icon={<Share2 size={21} aria-hidden />} action="wechat-share" feedback="share" />
              <PreviewActionButton label={copy.platformPreview.wow} icon={<Heart size={21} aria-hidden />} action="wechat-wow" fillActive />
            </span>
          </footer>
        </section>
      ) : null}

      {scene === 'share' ? (
        <section className="preview-stage">
          <div className="share-card" data-platform="wechat" data-preview-scene="share">
            <p className="share-title" data-preview={HEAD_TITLE}>
              {title}
            </p>
            {digest ? <p className="share-digest" data-preview={HEAD_DIGEST}>{digest}</p> : null}
            {coverUrl ? <ZoomImg className="share-thumb" src={coverUrl} data-preview={HEAD_COVER} fetchPriority="high" decoding="async" width={coverWidth} height={coverHeight} onZoom={onZoom} /> : null}
            {accountName ? <p className="share-from"><BookOpen className="channel-mark wechat-share-glyph" data-channel="wechat" aria-hidden />{accountName}</p> : null}
          </div>
        </section>
      ) : null}
      </PreviewSceneContent>
  )
}
