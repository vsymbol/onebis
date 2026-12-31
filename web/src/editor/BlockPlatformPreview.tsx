import type { ReactNode } from 'react'
import { HEAD_COVER, HEAD_TITLE, PREVIEW_ROLE } from '../../../src/core/preview.ts'
import type { Block } from '../../../src/core/blocks.ts'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { hasPublishField, platformContent } from '../../../src/core/platformContent.ts'
import { CoverImage, FeedCover, PreviewActions, PreviewAvatar, PreviewAuthor } from './PostPreview.tsx'
import type { PublishMetaShot } from '../lib/publishMeta.ts'
import { useCopy, getLocale } from '../lib/locale.tsx'
import { publishedTimeLabel } from '../lib/activityView.ts'
import { calendarDay } from '../lib/labels.ts'
import { mediaAssetUrl } from '../lib/http.ts'
import { cleanMarkdown } from '../lib/markdownText.ts'
import { PreviewSceneContent, previewOpenClick, usePreviewScene } from './PreviewScenes.tsx'
import { previewAuthorBio, usePreviewIdentity } from './usePreviewIdentity.ts'
import { PreviewActionButton, PreviewCommentEntry, PreviewFollowButton } from './PreviewControls.tsx'
import { ChevronLeft, ChevronRight, Headphones, Menu, MessageCircle, Plus, Search, X } from 'lucide-react'
import { CurvedShareIcon, ZhihuBackIcon, ZhihuHomeIcon, ZhihuMessageIcon, ZhihuMoreIcon } from './previewPlatformIcons.tsx'

function ZhihuNativeNav({ detail, onBack }: { detail: boolean; onBack?: () => void }) {
  const copy = useCopy().platformPreview
  if (!detail) return <>
    <header className="zhihu-feed-search">
      <PreviewActionButton label={copy.zhihuMenu} icon={<Menu size={24} aria-hidden />} action="zhihu-menu" feedback="preview" />
      <div className="zhihu-search-box">
        <PreviewActionButton className="zhihu-search-field" label={copy.search} action="zhihu-search" feedback="preview" showLabel />
        <PreviewActionButton className="zhihu-search-submit" label={copy.search} action="zhihu-search-submit" feedback="preview" showLabel />
      </div>
    </header>
    <nav className="zhihu-feed-channels" aria-label={copy.detail}>
      {[copy.follow, copy.zhihuRecommended, copy.zhihuHot, copy.zhihuStories, copy.zhihuKnowledge, copy.zhihuCircles].map((label, index) => <PreviewActionButton key={label} label={label} action={`zhihu-channel-${label}`} active={index === 1} feedback="preview" showLabel />)}
      <PreviewActionButton label={copy.zhihuListen} action="zhihu-listen" feedback="preview" showLabel />
    </nav>
  </>
  return <header className="zhihu-native-nav">
    {onBack ? <PreviewActionButton label={copy.backToFeed} icon={<ZhihuBackIcon size={24} />} action="zhihu-back" onActivate={onBack} /> : <span />}
    <PreviewActionButton label={copy.search} icon={<Search size={24} strokeWidth={2.2} aria-hidden />} action="zhihu-detail-search" feedback="preview" />
  </header>
}

function ZhihuMainTabs({ name, avatarUrl }: { name?: string; avatarUrl?: string }) {
  const copy = useCopy().platformPreview
  return <nav className="zhihu-main-tabs preview-main-tabs" aria-label={copy.actions}>
    <PreviewActionButton label={copy.tabHome} icon={<ZhihuHomeIcon size={28} />} action="zhihu-main-home" active feedback="preview" showLabel />
    <PreviewActionButton label={copy.zhihuKanshan} icon={<span className="zhihu-kanshan-icon" aria-hidden />} action="zhihu-main-kanshan" feedback="preview" showLabel />
    <PreviewActionButton className="zhihu-main-publish" label={copy.publish} icon={<Plus size={24} aria-hidden />} action="zhihu-main-publish" feedback="preview" />
    <PreviewActionButton label={copy.tabMessages} icon={<ZhihuMessageIcon size={28} />} action="zhihu-main-messages" feedback="preview" showLabel />
    <PreviewActionButton label={copy.zhihuMine} icon={<PreviewAvatar name={name} avatarUrl={avatarUrl} />} action="zhihu-main-me" feedback="preview" showLabel />
  </nav>
}

/** 信息流封面取正文首图时，详情里那张图也承担同一个封面角色；其余平台用显式封面字段。 */
export function previewCoverFromFirstFigure(line: string, coverFile: string): boolean {
  return line === 'appinn' || line === 'zhihu' || (line === 'juejin' && !coverFile)
}

export type BlockPlatformPreviewProps = {
  line: string
  id: string
  title: string
  html: string
  excerpt: string
  blocks: readonly Block[]
  meta: PublishMetaShot
  empty: ReactNode
  noTitle: string
  publishedAt?: string | null
}

function PlatformTags({ tags, variant, category }: { tags: readonly string[]; variant: 'juejin' | 'appinn' | 'plain'; category?: string }) {
  if (!tags.length && !category) return null
  if (variant === 'juejin') {
    return (
      <div className="preview-tags juejin-tag-list" data-preview={`${FIELD_ANCHOR.meta}.tags`}>
        {category ? <span data-preview={`${FIELD_ANCHOR.meta}.category`}>{category}</span> : null}
        {tags.map((tag) => <span key={tag}>{tag}</span>)}
      </div>
    )
  }
  if (variant === 'appinn') {
    return (
      <p className="preview-tags appinn-tag-list" data-preview={`${FIELD_ANCHOR.meta}.tags`}>
        {tags.map((tag) => <span key={tag}>{tag}</span>)}
      </p>
    )
  }
  return <p className="preview-tags" data-preview={`${FIELD_ANCHOR.meta}.tags`}>{tags.map((tag) => `#${tag}`).join(' ')}</p>
}

/** 块稿的详情、文章列表和节点主题列表。列表只组合摘要、封面等列表字段，不挂载整篇 HTML。 */
export function BlockPlatformPreview({
  line,
  id,
  title,
  html,
  excerpt,
  blocks,
  meta,
  empty,
  noTitle,
  publishedAt,
}: BlockPlatformPreviewProps) {
  const allCopy = useCopy()
  const copy = allCopy.platformPreview
  const isAnswer = platformContent(line)?.shape === 'answer'
  const { scene, setScene } = usePreviewScene()
  const identity = usePreviewIdentity(line)
  const accountName = identity?.name
  const avatarUrl = identity?.avatarUrl
  const authorBio = line === 'zhihu' ? previewAuthorBio(identity, copy.zhihuAuthorBio) : ''
  const isDetail = scene === 'detail'
  const time = publishedTimeLabel(publishedAt, isDetail ? 'calendar' : 'relative', allCopy, getLocale())
  const appinnFeedDate = line === 'appinn' && scene === 'feed' && publishedAt
    ? calendarDay(publishedAt).replaceAll('-', '/')
    : undefined
  const sspaiDate = line === 'sspai' && publishedAt ? new Date(`${calendarDay(publishedAt)}T12:00:00`) : null
  const sspaiDetailDate = line === 'sspai' && isDetail && sspaiDate
    ? copy.longCalendarDate(sspaiDate.getFullYear(), sspaiDate.getMonth() + 1, sspaiDate.getDate())
    : undefined
  const detailTime = sspaiDetailDate ?? time
  const feedTime = appinnFeedDate ?? time
  const firstFigureIndex = blocks.findIndex((block) => block.type === 'figure' && Boolean(block.file))
  const firstFigure = firstFigureIndex >= 0 ? blocks[firstFigureIndex] : undefined
  const firstFigureFile = firstFigure?.type === 'figure' ? firstFigure.file : ''
  const hasCover = hasPublishField(line, 'coverFile')
  const coverFromFigure = previewCoverFromFirstFigure(line, meta.coverFile)
  const coverFile = coverFromFigure ? firstFigureFile : hasCover ? meta.coverFile : ''
  const cover = coverFile ? mediaAssetUrl(line, id, coverFile) : ''
  const coverAnchor = coverFromFigure && firstFigureIndex >= 0 ? `${firstFigureIndex}` : HEAD_COVER
  const hasSummary = hasPublishField(line, 'summary')
  const rawSummary = hasSummary ? meta.summary.trim() || excerpt.trim() : excerpt.trim()
  const summary = line === 'zhihu' ? cleanMarkdown(rawSummary) : rawSummary
  const zhihuFigures = line === 'zhihu'
    ? blocks.flatMap((block) => block.type === 'figure' && block.file ? [block.file] : []).slice(0, 2)
    : []
  const declaration = allCopy.platformField.declaration.find((option) => option.value === meta.declaration)?.label ?? ''
  const titleNode = <h2 className="platform-title" data-preview={HEAD_TITLE} data-preview-role={PREVIEW_ROLE.title}>{title || noTitle}</h2>
  const category = hasPublishField(line, 'category') && meta.category ? (
    <span className="article-category" data-preview={`${FIELD_ANCHOR.meta}.category`}>{meta.category}</span>
  ) : null
  const tags = hasPublishField(line, 'tags') ? (
    <PlatformTags tags={meta.tags} variant={line === 'juejin' ? 'juejin' : line === 'appinn' ? 'appinn' : 'plain'} />
  ) : null
  const detailTags = line === 'juejin' ? (
    <PlatformTags tags={meta.tags} variant="juejin" category={meta.category} />
  ) : tags
  const declarationNode = hasPublishField(line, 'declaration') && meta.declaration !== 'none' ? (
    <p className="preview-declaration" data-preview={`${FIELD_ANCHOR.meta}.declaration`}>
      {copy.declaration}：{declaration}
    </p>
  ) : null
  const bodyNode = html.trim() ? <div className="outbox-block-body" dangerouslySetInnerHTML={{ __html: html }} /> : empty
  const submission = line === 'appinn' && (meta.summary || meta.websiteUrl || meta.price) ? (
    <dl className="preview-submission">
      {meta.summary ? (
        <div data-preview={`${FIELD_ANCHOR.meta}.summary`}>
          <dt>{allCopy.platformField.label.summary}</dt>
          <dd>{meta.summary}</dd>
        </div>
      ) : null}
      {meta.websiteUrl ? (
        <div data-preview={`${FIELD_ANCHOR.meta}.websiteUrl`}>
          <dt>{allCopy.platformField.label.websiteUrl}</dt>
          <dd><a href={meta.websiteUrl} target="_blank" rel="noreferrer">{meta.websiteUrl}</a></dd>
        </div>
      ) : null}
      {meta.price ? (
        <div data-preview={`${FIELD_ANCHOR.meta}.price`}>
          <dt>{allCopy.platformField.label.price}</dt>
          <dd>{meta.price}</dd>
        </div>
      ) : null}
    </dl>
  ) : null

  const detail = (
    <article className={`outbox-block-preview platform-${line} is-detail preview-surface-host`} data-platform={line} data-preview-scene="detail">
      <span className="preview-surface-layer" data-preview-role={PREVIEW_ROLE.surface} aria-hidden="true" />
      {line === 'zhihu' ? <ZhihuNativeNav detail={isDetail} onBack={() => setScene('feed')} /> : null}
      {line === 'v2ex' ? (
        <header className="v2ex-topic-header">
          <div className="v2ex-breadcrumb">
            <span>V2EX</span><span aria-hidden="true">›</span>
            {meta.node ? (
              <span className="v2ex-node" data-preview={`${FIELD_ANCHOR.meta}.node`}>{meta.node}</span>
            ) : <span>{copy.detail}</span>}
          </div>
          {titleNode}
          <PreviewAuthor name={accountName} avatarUrl={avatarUrl} time={time} timeline previewRole />
        </header>
      ) : null}

      {line === 'appinn' ? (
        <div className="appinn-breadcrumb">
          <span>AppInn</span><span aria-hidden="true">›</span><span>{copy.detail}</span>
        </div>
      ) : null}

      {line === 'sspai' ? (
        <div className="sspai-title-meta">
          {category}
          {detailTime ? <time className="sspai-publish-date" data-preview-role={PREVIEW_ROLE.meta}>{detailTime}</time> : null}
        </div>
      ) : null}

      {isAnswer ? <div className="zhihu-question">{titleNode}</div> : null}
      {!isAnswer && line !== 'v2ex' ? titleNode : null}

      {line === 'zhihu' ? <div className="zhihu-author-row">
        <PreviewAvatar name={accountName} avatarUrl={avatarUrl} previewRole />
        <div className="zhihu-author-copy">
          <span className="preview-author-name" data-preview-role={PREVIEW_ROLE.author}>{accountName}</span>
          <span className="zhihu-author-bio">{authorBio}</span>
        </div>
        <PreviewFollowButton labels={{ follow: `+ ${copy.follow}` }} />
        <PreviewActionButton label={copy.shareAction} icon={<CurvedShareIcon size={24} strokeWidth={2.2} />} action="zhihu-share" feedback="share" />
      </div> : null}
      {line === 'zhihu' ? <div className="zhihu-detail-meta">
        <PreviewActionButton className="zhihu-agree-entry" label={copy.zhihuAgreed} action="zhihu-agree-tip" feedback="preview" showLabel={false}>
          {copy.zhihuAgreed}
          <ChevronRight size={14} aria-hidden />
        </PreviewActionButton>
        <PreviewActionButton className="zhihu-listen-entry" label={copy.zhihuListenContent} icon={<Headphones size={18} aria-hidden />} action="zhihu-listen-entry" feedback="preview" showLabel />
      </div> : null}
      {line === 'sspai' ? <PreviewAuthor name={accountName} avatarUrl={avatarUrl} previewRole /> : null}
      {line === 'juejin' ? (
        <div className="juejin-byline">
          <PreviewAuthor name={accountName} avatarUrl={avatarUrl} time={time} previewRole />
        </div>
      ) : null}
      {line === 'appinn' ? (
        <div className="appinn-byline">
          {category}
          {time ? <time data-preview-role={PREVIEW_ROLE.meta}>{time}</time> : null}
          {accountName ? <span className="appinn-author-name" data-preview-role={PREVIEW_ROLE.author}>{accountName}</span> : null}
        </div>
      ) : null}

      {line === 'sspai' && hasCover ? <CoverImage src={cover} alt={title} anchor={HEAD_COVER} /> : null}
      {line === 'juejin' && cover && !coverFromFigure ? <CoverImage src={cover} alt={title} anchor={HEAD_COVER} /> : null}
      {declarationNode}
      {bodyNode}

      {line === 'v2ex' ? <PreviewActionButton className="v2ex-reply-entry" label={copy.replies} icon={<MessageCircle size={16} aria-hidden />} action="v2ex-replies" feedback="comment" showLabel /> : null}
      {submission}
      {detailTags}
      {line === 'zhihu' ? <div className="zhihu-detail-actions preview-dock">
        <PreviewCommentEntry placeholder={copy.zhihuJoinDiscussion} />
        <PreviewActions kind="answer" oppose share={false} showLabels={false} />
        <PreviewActionButton label={copy.more} icon={<ZhihuMoreIcon size={24} />} action="zhihu-more" feedback="preview" />
      </div> : null}
      {line === 'sspai' ? <PreviewActions kind="article" articleVariant="sspai" /> : null}
      {line === 'juejin' ? (
        <div className="juejin-actions-slot">
          <PreviewActions kind="article" articleVariant="juejin" showLabels={false} />
        </div>
      ) : null}
    </article>
  )

  let listContent: ReactNode
  if (scene === 'node-list') {
    listContent = (
      <table className="v2ex-topic-table">
        <colgroup>
          <col className="v2ex-topic-avatar-column" />
          <col />
          <col className="v2ex-topic-count-column" />
        </colgroup>
        <tbody>
          <tr className="v2ex-topic-row">
            <td className="v2ex-topic-avatar-cell">
              {accountName ? (
                <div className="v2ex-topic-avatar">
                  <PreviewAuthor name={accountName} avatarUrl={avatarUrl} previewRole />
                </div>
              ) : null}
            </td>
            <td className="v2ex-topic-main">
              {titleNode}
              <p className="v2ex-topic-meta">
                {accountName ? <span data-preview-role={PREVIEW_ROLE.author}>{accountName}</span> : null}
                {time ? <time data-preview-role={PREVIEW_ROLE.meta}>{time}</time> : null}
              </p>
            </td>
            <td className="v2ex-topic-count-cell">
              <PreviewActionButton className="v2ex-topic-reply" label={copy.replies} icon={<MessageCircle size={15} aria-hidden />} action="v2ex-topic-replies" feedback="comment" showLabel={false} />
            </td>
          </tr>
        </tbody>
      </table>
    )
  } else if (line === 'appinn') {
    listContent = (
      <div className={`preview-feed-body appinn-feed-layout${cover ? ' has-cover' : ''}`}>
        <FeedCover src={cover} alt={title} anchor={coverAnchor} />
        <div className="preview-feed-copy">
          {titleNode}
          <div className="appinn-feed-meta">
            {category}
            {feedTime ? <time data-preview-role={PREVIEW_ROLE.meta}>{feedTime}</time> : null}
          </div>
          {summary ? (
            <p className="preview-summary" data-preview={hasSummary ? `${FIELD_ANCHOR.meta}.summary` : FIELD_ANCHOR.body} data-preview-role={PREVIEW_ROLE.digest}>{summary}</p>
          ) : null}
          <span className="appinn-read-more">{allCopy.preview.readOriginal}<span aria-hidden="true"> →</span></span>
        </div>
      </div>
    )
  } else if (line === 'juejin') {
    listContent = (
      <div className={`preview-feed-body juejin-feed-layout${cover ? ' has-cover' : ''}`}>
        <div className="preview-feed-copy">
          {titleNode}
          {summary ? (
            <p className="preview-summary" data-preview={hasSummary ? `${FIELD_ANCHOR.meta}.summary` : FIELD_ANCHOR.body} data-preview-role={PREVIEW_ROLE.digest}>{summary}</p>
          ) : null}
          <div className="juejin-feed-footer">
            <PreviewAuthor name={accountName} avatarUrl={avatarUrl} time={time} previewRole />
            {category}
            <PreviewActions kind="article" articleVariant="juejin" comment={false} save={false} share={false} showLabels={false} />
            {tags}
          </div>
        </div>
        <FeedCover src={cover} alt={title} anchor={coverAnchor} />
      </div>
    )
  } else if (line === 'sspai') {
    listContent = (
      <div className={`preview-feed-body sspai-feed-layout${cover ? ' has-cover' : ''}`}>
        <div className="preview-feed-copy">
          {titleNode}
          <PreviewAuthor name={accountName} avatarUrl={avatarUrl} time={time} previewRole />
        </div>
        <FeedCover src={cover} alt={title} />
      </div>
    )
  } else {
    listContent = (
      <>
        {isAnswer ? <div className="zhihu-question">{titleNode}</div> : titleNode}
        <PreviewAuthor name={accountName} avatarUrl={avatarUrl} previewRole />
        <div className={`preview-feed-body zhihu-feed-layout${!isAnswer && cover ? ' has-cover' : ''}`}>
          <div className="preview-feed-copy">
            {summary ? (
              <p className="preview-summary" data-preview={hasSummary ? `${FIELD_ANCHOR.meta}.summary` : FIELD_ANCHOR.body}>{summary}</p>
            ) : null}
          </div>
          {isAnswer ? (
            zhihuFigures.length ? (
              <div className="zhihu-feed-figures">
                {zhihuFigures.map((file, index) => index === 0
                  ? <FeedCover key={file} src={mediaAssetUrl(line, id, file)} alt={title} anchor={coverAnchor} />
                  : <img key={file} className="platform-feed-cover" src={mediaAssetUrl(line, id, file)} alt={title} />)}
              </div>
            ) : null
          ) : <FeedCover src={cover} alt={title} anchor={coverAnchor} />}
        </div>
        {isAnswer ? (
          <div className="zhihu-feed-actions">
            <PreviewActions kind="answer" share={false} showLabels={false} />
            <PreviewActionButton className="zhihu-feed-dismiss" label={copy.zhihuDismiss} icon={<X size={20} aria-hidden />} action="zhihu-dismiss" feedback="preview" />
          </div>
        ) : null}
      </>
    )
  }

  const nodePagination = <nav className="v2ex-node-pagination" aria-label={copy.v2exAllTopics}>
    <PreviewActionButton label={copy.previousPage} action="v2ex-previous-page" feedback="preview" showLabel={false} icon={<ChevronLeft size={15} aria-hidden />} />
    <span aria-current="page">{copy.page}</span>
    <PreviewActionButton label={copy.nextPage} action="v2ex-next-page" feedback="preview" showLabel={false} icon={<ChevronRight size={15} aria-hidden />} />
    <PreviewActionButton className="v2ex-jump-page" label={copy.jumpToPage} action="v2ex-jump-page" feedback="preview" showLabel />
  </nav>

  const list = (
    <article className={`outbox-block-preview platform-${line} is-${scene} preview-surface-host preview-open`} data-platform={line} data-preview-scene={scene} onClick={previewOpenClick(() => setScene('detail'))}>
      <span className="preview-surface-layer" data-preview-role={PREVIEW_ROLE.surface} aria-hidden="true" />
      {line === 'zhihu' ? <ZhihuNativeNav detail={false} /> : null}
      {line === 'v2ex' && scene === 'node-list' ? <>
        <header className="v2ex-node-header">
          <div className="v2ex-breadcrumb">
            <span>V2EX</span><span aria-hidden="true">›</span>
            {meta.node ? <span className="v2ex-node" data-preview={`${FIELD_ANCHOR.meta}.node`}>{meta.node}</span> : <span>{copy.detail}</span>}
          </div>
          <PreviewFollowButton className="v2ex-node-subscribe" action="v2ex-node-subscribe" labels={{ follow: copy.v2exSubscribe, following: copy.v2exSubscribed }} />
        </header>
        <nav className="v2ex-node-tabs"><PreviewActionButton label={copy.v2exAllTopics} action="v2ex-all-topics" active feedback="preview" showLabel /></nav>
        <div className="v2ex-node-search">
          <span className="v2ex-search-field"><Search size={14} aria-hidden />{copy.v2exSearchNode}</span>
          <PreviewActionButton className="v2ex-search-submit" label={copy.search} action="v2ex-node-search" feedback="preview" showLabel />
        </div>
        {nodePagination}
      </> : null}
      {listContent}
      {line === 'v2ex' && scene === 'node-list' ? <div className="v2ex-node-footer-pagination">{nodePagination}</div> : null}
    </article>
  )

  return (
    <section className="preview-stage">
      <PreviewSceneContent>
        {isDetail ? detail : <>{list}{line === 'zhihu' ? <ZhihuMainTabs name={accountName} avatarUrl={avatarUrl} /> : null}</>}
      </PreviewSceneContent>
    </section>
  )
}
