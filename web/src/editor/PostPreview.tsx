import { useCallback, useLayoutEffect, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  MessageCircleMore,
  Star,
  ThumbsUp,
  Zap,
} from 'lucide-react'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { HEAD_COVER, PREVIEW_ROLE } from '../../../src/core/preview.ts'
import { formatXhsTopics } from '../../../src/core/xhsTopics.ts'
import { useCopy } from '../lib/locale.tsx'
import { PreviewActionButton, type PreviewActionKind, type PreviewFeedbackKind } from './PreviewControls.tsx'
import { BoxShareIcon, ZhihuAgreeIcon, ZhihuCommentIcon, ZhihuOpposeIcon, ZhihuStarIcon } from './previewPlatformIcons.tsx'

export type PreviewImage = { file: string; url: string }

export type ImageSelection = {
  getSnapshot: () => number
  subscribe: (listener: () => void) => () => void
  setIndex: (index: number) => void
}

export function createImageSelection(): ImageSelection {
  let index = 0
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => index,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setIndex(next) {
      if (next === index) return
      index = next
      for (const listener of listeners) listener()
    },
  }
}

function useImageIndex(selection: ImageSelection): number {
  return useSyncExternalStore(selection.subscribe, selection.getSnapshot, selection.getSnapshot)
}

export function useImageSelected(selection: ImageSelection, index: number): boolean {
  const selected = useCallback(() => selection.getSnapshot() === index, [selection, index])
  return useSyncExternalStore(selection.subscribe, selected, selected)
}

export function PreviewAvatar({ name, avatarUrl, previewRole = false }: { name?: string; avatarUrl?: string; previewRole?: boolean }) {
  const [failedAvatar, setFailedAvatar] = useState('')
  if (!name) return null
  const role = previewRole ? PREVIEW_ROLE.avatar : undefined
  const showAvatarImage = avatarUrl && failedAvatar !== avatarUrl
  return showAvatarImage
    ? <img className="preview-avatar" src={avatarUrl} alt="" data-preview-role={role} onError={() => setFailedAvatar(avatarUrl ?? '')} />
    : <span className="preview-avatar" aria-hidden data-preview-role={role}>{name.slice(0, 1)}</span>
}

export function PreviewAuthor({
  name,
  handle,
  avatarUrl,
  time,
  timeline = false,
  trailing,
  avatarOnly = false,
  previewRole = false,
}: {
  name?: string
  handle?: string
  avatarUrl?: string
  time?: string
  /** 时间线帖子把头像放在左列，昵称和时间放在内容列。 */
  timeline?: boolean
  trailing?: ReactNode
  avatarOnly?: boolean
  /** 主作者才标记共享角色，避免导航和底栏里的次要头像抢同名。 */
  previewRole?: boolean
}) {
  if (!name && !handle && !time) return null
  const identity = avatarOnly ? null : (
    <>
      {name ? <span className="preview-author-name" data-preview-role={previewRole ? PREVIEW_ROLE.author : undefined}>{name}</span> : null}
      {handle ? <span className="preview-author-handle">{handle}</span> : null}
      {time ? <time className="preview-time" data-preview-role={previewRole ? PREVIEW_ROLE.meta : undefined}>{time}</time> : null}
    </>
  )
  return (
    <div className="preview-author">
      <PreviewAvatar name={name} avatarUrl={avatarUrl} previewRole={previewRole} />
      {!avatarOnly && (timeline ? <div className={`preview-author-meta${handle ? ' has-handle' : ''}`}>{identity}{trailing}</div> : <>{identity}{trailing}</>)}
    </div>
  )
}

export function PreviewTopics({ topics }: { topics: readonly string[] }) {
  if (!topics.length) return null
  return <p className="preview-topics" data-preview={FIELD_ANCHOR.topics}>{formatXhsTopics(topics)}</p>
}

export function PreviewActions({
  kind = 'article',
  articleVariant = 'sspai',
  oppose = false,
  comment = true,
  save = true,
  share = true,
  showLabels = true,
}: {
  kind?: 'answer' | 'article'
  articleVariant?: 'sspai' | 'juejin'
  oppose?: boolean
  comment?: boolean
  save?: boolean
  share?: boolean
  showLabels?: boolean
}) {
  const copy = useCopy().platformPreview
  type ActionItem = {
    icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }>
    label: string
    kind?: PreviewActionKind
    feedback?: PreviewFeedbackKind
    fillActive?: boolean
  }
  const optional = (show: boolean | undefined, item: ActionItem): ActionItem[] => show ? [item] : []
  const answerItems: ActionItem[] = [
    { icon: ZhihuAgreeIcon, label: copy.agree, kind: 'agree', fillActive: true },
    ...optional(oppose, { icon: ZhihuOpposeIcon, label: copy.oppose, kind: 'oppose', fillActive: true }),
    ...optional(save, { icon: ZhihuStarIcon, label: copy.save, kind: 'save', fillActive: true }),
    ...optional(comment, { icon: ZhihuCommentIcon, label: copy.comments, feedback: 'comment' }),
  ]
  const articleItems: ActionItem[] = articleVariant === 'juejin'
    ? [
        { icon: ThumbsUp, label: copy.like, kind: 'like', fillActive: true },
        ...optional(comment, { icon: MessageCircleMore, label: copy.comments, feedback: 'comment' }),
        ...optional(save, { icon: Star, label: copy.save, kind: 'save', fillActive: true }),
      ]
    : [
        { icon: Zap, label: copy.like, kind: 'like', fillActive: true },
        ...optional(comment, { icon: MessageCircle, label: copy.comments, feedback: 'comment' }),
        ...optional(save, { icon: Bookmark, label: copy.save, kind: 'save', fillActive: true }),
      ]
  const items = kind === 'answer' ? answerItems : articleItems
  return (
    <div className={`preview-actions preview-actions-${kind}`} aria-label={copy.actions}>
      {items.map(({ icon: Icon, label, kind: actionKind, feedback, fillActive }) => (
        <PreviewActionButton
          key={label}
          label={label}
          icon={<Icon size={17} aria-hidden />}
          action={`article-${kind}-${label}`}
          kind={actionKind}
          showLabel={showLabels}
          feedback={feedback}
          fillActive={fillActive}
        />
      ))}
      {share ? (
        <PreviewActionButton
          label={copy.shareAction}
          icon={<BoxShareIcon size={17} />}
          action={`article-${kind}-share`}
          showLabel={showLabels}
          feedback="share"
        />
      ) : null}
    </div>
  )
}

/** 原生滚动是唯一图片位置来源；当前页由滚动位置计算，按钮和中栏定位都调用 scrollIntoView。 */
export function ImageCarousel({
  images,
  selection,
  onRevealEditor,
  onOpen,
  label,
  dots,
}: {
  images: PreviewImage[]
  selection: ImageSelection
  onRevealEditor?: (index: number) => void
  /** 列表/发现页里点图进入详情；详情页不传，只切换当前图。 */
  onOpen?: () => void
  label: string
  /** replace：用圆点替代页码胶囊；below：页码胶囊保留，圆点另起一行放在图片下方。 */
  dots?: 'replace' | 'below'
}) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const copy = useCopy().platformPreview
  const index = useImageIndex(selection)
  const current = Math.min(index, Math.max(0, images.length - 1))
  useLayoutEffect(() => {
    const container = root
    if (!container) return
    selection.setIndex(0)
    container.scrollLeft = 0
  }, [root, selection])

  if (!images.length) return <div className="preview-image-empty">{label}</div>

  function scrollTo(next: number) {
    const safe = Math.max(0, Math.min(images.length - 1, next))
    const container = root
    container?.scrollTo({ left: safe * container.clientWidth, behavior: 'smooth' })
    selection.setIndex(safe)
    onRevealEditor?.(safe)
  }

  function onScroll() {
    const container = root
    if (!container) return
    const width = container.clientWidth
    if (width <= 0) return
    const next = Math.max(0, Math.min(images.length - 1, Math.round(container.scrollLeft / width)))
    if (next !== current) {
      selection.setIndex(next)
      onRevealEditor?.(next)
    }
  }

  const dotsContent = images.map((image, imageIndex) => (
    <span key={`${image.file}-${imageIndex}`} className={imageIndex === current ? 'is-current' : undefined} />
  ))
  return (
    <>
    <div className="image-carousel" data-preview={`${FIELD_ANCHOR.images}.${current}`} onClick={(event) => event.stopPropagation()}>
      <div
        className="image-carousel-track"
        ref={setRoot}
        onScroll={onScroll}
        tabIndex={0}
        role="group"
        aria-label={`${label}，${current + 1}/${images.length}`}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') { event.preventDefault(); scrollTo(current - 1) }
          if (event.key === 'ArrowRight') { event.preventDefault(); scrollTo(current + 1) }
        }}
      >
        {images.map((image, imageIndex) => (
          <button
            type="button"
            className="image-carousel-slide"
            data-image-index={imageIndex}
            key={`${image.file}-${imageIndex}`}
            aria-label={`${label} ${imageIndex + 1}`}
            onClick={() => { selection.setIndex(imageIndex); onRevealEditor?.(imageIndex); onOpen?.() }}
          >
            <img src={image.url} alt={`${label} ${imageIndex + 1}`} draggable={false} data-preview-role={imageIndex === 0 ? PREVIEW_ROLE.cover : undefined} />
          </button>
        ))}
      </div>
      {images.length > 1 ? <>
        <span className={`image-carousel-count${dots === 'replace' ? ' has-dots' : ''}`} aria-label={`${current + 1} / ${images.length}`}>
          {dots === 'replace' ? dotsContent : `${current + 1} / ${images.length}`}
        </span>
        {current > 0 ? <button type="button" className="image-carousel-arrow prev" aria-label={copy.previousImage} onClick={() => scrollTo(current - 1)}><ChevronLeft size={18} /></button> : null}
        {current < images.length - 1 ? <button type="button" className="image-carousel-arrow next" aria-label={copy.nextImage} onClick={() => scrollTo(current + 1)}><ChevronRight size={18} /></button> : null}
      </> : null}
    </div>
    {dots === 'below' && images.length > 1 ? (
      <span className="image-carousel-dots" aria-hidden="true">{dotsContent}</span>
    ) : null}
    </>
  )
}

export function LocationLine({ location }: { location: string }) {
  if (!location) return null
  return <p className="preview-location" data-preview={`${FIELD_ANCHOR.meta}.location`}>{location}</p>
}

export function CoverImage({ src, alt, anchor = 'head.cover' }: { src: string; alt: string; anchor?: string }) {
  if (!src) return null
  return <img className="article-cover" src={src} alt={alt} data-preview={anchor} data-preview-role={PREVIEW_ROLE.cover} />
}

/** 列表封面与正文头图共用资源地址和定位锚点，只保留各自的样式类。 */
export function FeedCover({ src, alt, anchor = HEAD_COVER }: { src: string; alt: string; anchor?: string }) {
  if (!src) return null
  return <img className="platform-feed-cover" src={src} alt={alt} data-preview={anchor} data-preview-role={PREVIEW_ROLE.cover} />
}
