import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Field } from '@base-ui/react/field'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router'
import { ChevronLeft, Forward, Heart, Maximize2, Menu, MessageCircleMore, MessageSquare, PictureInPicture2, Plus, Search, Share2, SquarePlus, Star, ThumbsUp, UserRound } from 'lucide-react'
import { editGroup } from '../../../src/core/editHistory.ts'
import { CopyButton } from '../components/CopyButton.tsx'
import { Markdown } from '../components/MdRead.tsx'
import { ShipPanel } from '../components/ShipPanel.tsx'
import { DocTrail } from '../editor/DocTrail.tsx'
import { MarkedField } from '../editor/MarkedField.tsx'
import { BodyCard } from './ArticleBodyFields'
import { FieldCard } from '../editor/FieldCard.tsx'
import { focusEdit } from '../editor/previewSync.ts'
import { LocationLine, PreviewTopics } from '../editor/PostPreview.tsx'
import { PreviewSceneContent, previewOpenClick, usePreviewScene } from '../editor/PreviewScenes.tsx'
import { usePreviewIdentity } from '../editor/usePreviewIdentity.ts'
import type { PreviewScene } from '../../../src/core/platformContent.ts'
import type { RemoteShot } from '../editor/RemoteDiff.tsx'
import { usePreviewFollow } from '../editor/usePreviewFollow.ts'
import { useEditStack } from '../editor/useEditStack.ts'
import { useRevisionBook } from '../editor/useRevisionBook.ts'
import { filmFile } from '../lib/labels.ts'
import { apiText } from '../../../src/locale/apiCopy.ts'
import { getLocale, useCopy } from '../lib/locale.tsx'
import { isOverlayBlur, useDeskDirty } from '../components/LeaveDirty.tsx'
import { PageError, PageLoading } from '../components/PageState.tsx'
import { noteCopied } from '../lib/events.tsx'
import { copyText } from '../lib/shipPng.ts'
import { notify } from '../ui/Toast'
import { Button } from '../ui/Button'
import { filmCheckQuery, filmDocQuery, filmListQuery, lineStandardsQuery, productAccountQuery, queryClient } from '../lib/query.ts'
import { publishedTimeLabel } from '../lib/activityView.ts'
import { registerDeskRoute } from '../lib/deskRouteTarget.ts'
import { Standards } from './Standards'
import { listStageHref, matchesListStage, parseListStage, firstWorkRow } from '../lib/queueAttention.ts'
import { usePatchWithCheckMutation } from '../lib/mutations.ts'
import { useManuscriptSave, type SaveRequest } from '../editor/useManuscriptSave.ts'
import { advanceFieldBaseline, mergeFields } from '../editor/manuscriptMerge.ts'
import { type Stage } from '../../../src/core/status.ts'
import { labeledText } from '../../../src/core/revisions.ts'
import { VIDEO_CAPTION_MAX, type VideoLine } from '../../../src/core/kindBase.ts'
import { deskClientId, getJson, mediaAssetUrl, postJson, uploadMedia, type ArtifactInfo, type Readiness, type ShipMeta as ShipFields, type ShipMetaPatch } from '../lib/http.ts'
import { PreviewPane } from '../components/PreviewToggle.tsx'
import { DeskList } from '../desk/DeskList.tsx'
import { DeskEmptyCreate } from '../desk/DeskEmptyCreate.tsx'
import { DeskMiddlePane, DeskPageFrame } from '../desk/DeskPage.tsx'
import { DeskPanes } from '../desk/DeskPanes.tsx'
import { deskPaneProps, useChannelDesk, type ChannelFrame } from '../desk/useChannelDesk.tsx'
import { DocHeader } from '../desk/DocHeader.tsx'
import { DocOutline } from '../desk/DocOutline.tsx'
import { FIELD_ANCHOR, filmOutline } from '../desk/outline.ts'
import { HEAD_COVER, HEAD_TITLE, PREVIEW_ROLE } from '../../../src/core/preview.ts'
import { useDeskCommands } from '../desk/useDeskCommands.ts'
import { useDeskPreview } from '../desk/useDeskPreview.ts'
import { useDeskListNav, useOpenFirstRow } from '../desk/useDeskListNav.ts'
import { useCreateManuscript } from '../desk/useCreateManuscript.ts'
import { scrollToAnchor, useDocOutlineSpy } from '../desk/useDocOutline.ts'
import { ChipInput } from '../components/ChipInput.tsx'
import { composePublishText, formatTopicList } from '../../../src/core/platformContent.ts'
import { COVER_ACCEPT, ImageField } from '../components/ImageField.tsx'
import { copyMediaImage } from '../lib/imageCopy.ts'
import { PreviewActionButton, PreviewCommentEntry, PreviewFollowButton, usePreviewInteraction } from '../editor/PreviewControls.tsx'

type FilmRow = {
  id: string
  title: string
  recipe: string
  stage: Stage
  revision: string
  publishedBehind?: boolean
  updatedAt: string
} & Pick<ShipFields, 'ship' | 'publishedAt'>

type FilmDetail = FilmRow & ShipFields & {
  caption: string
  generated: string[]
  video: string
  cover: string
  coverNote: string
  topics: string[]
  location: string
  artifacts?: ArtifactInfo[]
}

// 从其它栏目点进来时，先把列表和第一篇稿件取好，过渡直接落到编辑态。
for (const line of ['douyin', 'wechat-channels'] as const) {
  registerDeskRoute(`/${line}`, async (href) => {
    const url = new URL(href, window.location.origin)
    if (url.pathname !== `/${line}`) return null
    const api = `/api/${line}`
    const { items } = await queryClient.ensureQueryData(filmListQuery<FilmRow>(api))
    const first = firstWorkRow(items, parseListStage(url.search))
    if (!first) return null
    await queryClient.ensureQueryData(filmDocQuery<FilmDetail>(api, first.id))
    return `/${line}/films/${first.id}${url.search}${url.hash}`
  })
}

/** 视频头像加载失败时退回账号首字，不把裂图带进读者预览。 */
function FilmAvatar({ name, url, className, previewRole = false }: { name: string; url?: string; className: string; previewRole?: boolean }) {
  const [failedUrl, setFailedUrl] = useState('')
  return (
    <span className={className} data-preview-role={previewRole ? PREVIEW_ROLE.avatar : undefined}>
      {url && failedUrl !== url ? <img src={url} alt="" onError={() => setFailedUrl(url)} /> : name.slice(0, 1)}
    </span>
  )
}

/** 两个视频平台共用原生播放器；互动区位置由平台配置决定。 */
function FilmPreview({
  line,
  id,
  detail,
  title,
  caption,
  topics,
  location,
  onFocusField,
  paneRef,
}: {
  line: VideoLine
  id: string
  detail: FilmDetail
  title: string
  caption: string
  topics: string[]
  location: string
  onFocusField: (anchor: string) => void
  paneRef: RefObject<HTMLDivElement | null>
}) {
  const identity = usePreviewIdentity(line)
  const accountName = identity?.name
  const src = detail.video ? mediaAssetUrl(line, id, detail.video) : ''
  const poster = detail.cover ? mediaAssetUrl(line, id, detail.cover) : ''
  const captionText = caption.trim()
  const showCaption = captionText.length > 0 && captionText !== title.trim()
  const videoRef = useRef<HTMLVideoElement>(null)

  function togglePlay() {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play()
    else video.pause()
  }

  return (
    <PreviewPane paneRef={paneRef} onClick={(event) => {
      const hit = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-preview]') : null
      const anchor = hit?.dataset.preview
      if (anchor) onFocusField(anchor)
    }}>
      <FilmScene line={line} detail={detail} title={title} caption={caption} topics={topics} location={location} onFocusCut={onFocusField} accountName={accountName} identity={identity} src={src} poster={poster} captionText={captionText} showCaption={showCaption} videoRef={videoRef} togglePlay={togglePlay} />
    </PreviewPane>
  )
}

function FilmScene(props: {
  line: VideoLine
  detail: FilmDetail
  title: string
  caption: string
  topics: string[]
  location: string
  onFocusCut: (anchor: string) => void
  accountName?: string
  identity: ReturnType<typeof usePreviewIdentity>
  src: string
  poster: string
  captionText: string
  showCaption: boolean
  videoRef: React.RefObject<HTMLVideoElement | null>
  togglePlay: () => void
}) {
  const { line, detail } = props
  const copy = useCopy()
  const { scene: currentScene, setScene } = usePreviewScene()
  const publishedAt = publishedTimeLabel(
    detail.publishedAt,
    line === 'wechat-channels' || currentScene === 'feed' ? 'relative' : 'calendar',
    copy,
    getLocale(),
  )
  return <FilmPreviewBody {...props} currentScene={currentScene} setScene={setScene} publishedAt={publishedAt} />
}

function FilmPreviewBody(props: {
  line: VideoLine
  detail: FilmDetail
  title: string
  caption: string
  topics: string[]
  location: string
  onFocusCut: (anchor: string) => void
  currentScene: PreviewScene
  setScene: (scene: PreviewScene) => void
  publishedAt?: string
  accountName?: string
  identity: ReturnType<typeof usePreviewIdentity>
  src: string
  poster: string
  captionText: string
  showCaption: boolean
  videoRef: React.RefObject<HTMLVideoElement | null>
  togglePlay: () => void
}) {
  const { line, detail, title, topics, location, onFocusCut, currentScene, setScene, publishedAt, accountName, identity, src, poster, captionText, showCaption, videoRef, togglePlay } = props
  const [fullscreenTop, setFullscreenTop] = useState<number>()
  useLayoutEffect(() => {
    const video = videoRef.current
    if (line !== 'douyin' || currentScene !== 'feed' || !src || !video) {
      setFullscreenTop(undefined)
      return
    }
    const stage = video.parentElement
    if (!stage) return
    const updatePosition = () => {
      const { videoWidth, videoHeight } = video
      if (!videoWidth || !videoHeight || videoWidth < videoHeight) {
        setFullscreenTop(undefined)
        return
      }
      const width = stage.clientWidth
      const height = stage.clientHeight
      const contentHeight = Math.min(height, width * videoHeight / videoWidth)
      setFullscreenTop((height + contentHeight) / 2)
    }
    updatePosition()
    video.addEventListener('loadedmetadata', updatePosition)
    const observer = new ResizeObserver(updatePosition)
    observer.observe(stage)
    return () => {
      video.removeEventListener('loadedmetadata', updatePosition)
      observer.disconnect()
    }
  }, [line, currentScene, src, videoRef])
  const copy = useCopy()
  const { active, toggleFollow } = usePreviewInteraction()
  const following = Boolean(active['author-follow'])
  const channelTabs = [copy.platformPreview.following, copy.platformPreview.channelFriends, copy.platformPreview.channelRecommend]
  const mainTabs = [copy.platformPreview.tabHome, copy.platformPreview.tabFriends, copy.platformPreview.tabMessages, copy.platformPreview.tabMe]
  return (
      <PreviewSceneContent>
      <div className="film-preview">
        <div className={`film-phone film-phone-${line} preview-surface-host${currentScene === 'feed' ? ' preview-open' : ''}`} data-platform={line} data-preview-scene={currentScene} onClick={currentScene === 'feed' ? previewOpenClick(() => setScene('detail')) : undefined}>
          <span className="preview-surface-layer" data-preview-role={PREVIEW_ROLE.surface} aria-hidden="true" />
          {line === 'douyin' && currentScene === 'feed' ? (
            <nav className="film-channel-bar">
              <PreviewActionButton className="film-channel-menu" label={copy.platformPreview.more} icon={<Menu size={21} aria-hidden />} action="douyin-menu" feedback="preview" />
              <div className="film-channel-tabs film-douyin-channels">
                {[copy.platformPreview.douyinFeatured, copy.platformPreview.douyinHot, copy.platformPreview.douyinGroupBuy, copy.platformPreview.following, copy.platformPreview.channelRecommend].map((label) => <PreviewActionButton key={label} label={label} action={`douyin-channel-${label}`} active={label === copy.platformPreview.channelRecommend} feedback="preview" />)}
              </div>
              <PreviewActionButton className="film-channel-search" label={copy.platformPreview.search} icon={<Search size={19} aria-hidden />} action="douyin-search" feedback="preview" />
            </nav>
          ) : (
            <div className="film-detail-nav">
              <PreviewActionButton label={copy.platformPreview.backToFeed} icon={<ChevronLeft size={23} aria-hidden />} action={`${line}-back`} onActivate={() => setScene('feed')} />
              {line === 'douyin' && currentScene === 'detail' ? <PreviewActionButton className="film-detail-search" label={`${copy.platformPreview.douyinSearchPlaceholder}，${copy.platformPreview.search}`} action="douyin-detail-search" feedback="preview" showLabel={false}><Search size={17} aria-hidden /><span className="film-detail-search-placeholder">{copy.platformPreview.douyinSearchPlaceholder}</span><span className="film-detail-search-submit">{copy.platformPreview.search}</span></PreviewActionButton> : null}
              {line === 'wechat-channels' ? <PreviewActionButton className="channels-pip" label={copy.platformPreview.channelsPip} icon={<PictureInPicture2 size={21} aria-hidden />} action="channels-pip" feedback="preview" /> : null}
              {line === 'wechat-channels' && currentScene === 'feed' ? <>
                <nav className="film-channel-tabs">
                  {channelTabs.map((label) => <PreviewActionButton key={label} label={label} action={`channels-channel-${label}`} active={label === copy.platformPreview.channelRecommend} feedback="preview">{label === copy.platformPreview.channelFriends ? <Heart size={15} aria-hidden /> : null}</PreviewActionButton>)}
                </nav>
                <span className="channels-feed-actions">
                  <PreviewActionButton label={copy.platformPreview.search} icon={<Search size={20} aria-hidden />} action="channels-feed-search" feedback="preview" />
                  <PreviewActionButton label={copy.platformPreview.accountCenter} icon={<UserRound size={20} aria-hidden />} action="channels-feed-account" feedback="preview" />
                </span>
              </> : null}
            </div>
          )}
          {src ? (
            <video
              className="film-video"
              key={src}
              ref={videoRef}
              src={src}
              poster={poster || undefined}
              playsInline
              preload="metadata"
              tabIndex={0}
              aria-label={title || copy.douyin.cutUrl}
              onClick={togglePlay}
              onKeyDown={(event) => {
                if (event.key !== ' ' && event.key !== 'Enter') return
                event.preventDefault()
                togglePlay()
              }}
            />
          ) : poster ? <img className="film-video" src={poster} alt={title} data-preview={HEAD_COVER} data-preview-role={PREVIEW_ROLE.cover} /> : null}
          {!src ? (
            <div className="film-phone-empty">
              <p>{copy.douyin.noCut}</p>
              <Button size="sm" onClick={() => onFocusCut(FIELD_ANCHOR.cut)}>{copy.douyin.uploadVideo}</Button>
            </div>
          ) : null}
          {line === 'douyin' && currentScene === 'feed' && fullscreenTop !== undefined ? <PreviewActionButton className="film-fullscreen-entry" style={{ top: fullscreenTop }} label={copy.platformPreview.douyinFullscreen} icon={<Maximize2 size={17} aria-hidden />} action="douyin-fullscreen" feedback="preview" showLabel /> : null}
          <div className="film-phone-copy">
            {line === 'douyin' && accountName ? <p className="film-phone-account" data-preview-role={PREVIEW_ROLE.author}>@{accountName}</p> : null}
            <p className="film-phone-title" data-preview={HEAD_TITLE} data-preview-role={PREVIEW_ROLE.title}>{title.trim() || copy.noTitle}</p>
            {showCaption ? <p className="film-phone-meta" data-preview={FIELD_ANCHOR.caption} data-preview-role={PREVIEW_ROLE.body}>{captionText}</p> : null}
            <PreviewTopics topics={topics} />
            <LocationLine location={location} />
            {publishedAt ? <time className="film-phone-time" dateTime={detail.publishedAt ?? undefined} data-preview-role={PREVIEW_ROLE.meta}>{publishedAt}</time> : null}
          </div>
          {line === 'wechat-channels' ? (
            <div className="film-phone-bar">
              {accountName ? (
                <div className="film-phone-author">
                  <FilmAvatar name={accountName} url={identity?.avatarUrl} className="film-phone-author-avatar" previewRole />
                  <span className="film-phone-author-copy">
                    <span className="film-phone-author-name" data-preview-role={PREVIEW_ROLE.author}>{accountName}</span>
                  </span>
                  {currentScene === 'feed' ? <PreviewFollowButton className="film-phone-follow" /> : null}
                </div>
              ) : null}
              <div className="film-phone-actions">
                <PreviewActionButton className="film-action" label={copy.platformPreview.like} icon={<ThumbsUp />} action="channels-thumb" kind="like" fillActive />
                <PreviewActionButton className="film-action" label={copy.platformPreview.shareAction} icon={<Forward />} action="channels-share" feedback="share" />
                <PreviewActionButton className="film-action" label={copy.platformPreview.love} icon={<Heart />} action="channels-heart" kind="love" fillActive />
                <PreviewActionButton className="film-action" label={copy.platformPreview.comments} icon={<MessageSquare />} action="channels-comments" feedback="comment" />
              </div>
            </div>
          ) : (
            <div className="film-phone-actions">
              {accountName ? (
                <button type="button" className="film-phone-rail-avatar" aria-label={following ? copy.platformPreview.following : copy.platformPreview.follow} aria-pressed={following} onClick={(event) => { event.stopPropagation(); toggleFollow() }}>
                  <FilmAvatar name={accountName} url={identity?.avatarUrl} className="film-avatar-inner" previewRole />
                  {!following ? <span className="film-rail-plus"><Plus size={12} /></span> : null}
                </button>
              ) : null}
              <PreviewActionButton className="film-action" label={copy.platformPreview.like} icon={<Heart />} action="douyin-like" kind="like" fillActive />
              <PreviewActionButton className="film-action" label={copy.platformPreview.comments} icon={<MessageCircleMore />} action="douyin-comments" feedback="comment" />
              <PreviewActionButton className="film-action" label={copy.platformPreview.save} icon={<Star />} action="douyin-save" kind="save" fillActive />
              <PreviewActionButton className="film-action" label={copy.platformPreview.shareAction} icon={<Share2 />} action="douyin-share" feedback="share" />
              <span className="film-music-disc" aria-hidden />
            </div>
          )}
          {line === 'douyin' && currentScene === 'detail' ? (
            <div className="film-detail-comment">
              <PreviewCommentEntry placeholder={copy.platformPreview.commentPlaceholder} />
            </div>
          ) : null}
          {line === 'douyin' && currentScene === 'feed' ? (
            <nav className="film-main-tabs">
              {mainTabs.slice(0, 2).map((label) => <PreviewActionButton key={label} label={label} action={`douyin-main-${label}`} active={label === copy.platformPreview.tabHome} feedback="preview" />)}
              <PreviewActionButton className="film-main-plus" label={copy.platformPreview.publish} icon={<SquarePlus size={25} aria-hidden />} action="douyin-publish" feedback="preview" />
              {mainTabs.slice(2).map((label) => <PreviewActionButton key={label} label={label} action={`douyin-main-${label}`} active={false} feedback="preview" />)}
            </nav>
          ) : null}
        </div>
      </div>
      </PreviewSceneContent>
  )
}

type FilmShot = { title: string; caption: string; video: string; cover: string; coverNote: string; topics: string[]; location: string }
type FilmPatch = ShipMetaPatch & {
  title?: string
  caption?: string
  video?: string
  cover?: string
  coverNote?: string
  topics?: string[]
  location?: string
}

function sameFilm(a: FilmShot, b: FilmShot) {
  return a.title === b.title && a.caption === b.caption && a.video === b.video && a.cover === b.cover && a.coverNote === b.coverNote &&
    a.location === b.location && a.topics.length === b.topics.length && a.topics.every((topic, index) => topic === b.topics[index])
}

function FilmDoc({
  line,
  id,
  detail,
  check,
  onSynced,
  previewOpen,
  onTogglePreview,
  renderList,
  frame,
}: {
  line: VideoLine
  id: string
  detail: FilmDetail
  check: Readiness | null
  onSynced: (next: FilmDetail, nextCheck: Readiness) => void
  previewOpen: boolean
  onTogglePreview: () => void
  renderList: (outline?: ReactNode) => ReactNode
  frame: ChannelFrame
}) {
  const copy = useCopy()
  const api = `/api/${line}`
  const patchFilm = usePatchWithCheckMutation<FilmDetail, Readiness>(
    `${api}/${encodeURIComponent(id)}`,
    `${api}/${encodeURIComponent(id)}/readiness`,
    onSynced,
  )
  const saveQueue = useManuscriptSave<FilmPatch, FilmDetail>({
    revision: detail.revision,
    updatedAt: detail.updatedAt,
    send: async (patch, expectedRevision) => {
      const { detail: next } = await patchFilm.mutateAsync({ ...patch, expectedRevision, clientId: deskClientId })
      return next
    },
    buildCurrent: () => buildFilmRequest(),
    reload: () => getJson<FilmDetail>(`${api}/${encodeURIComponent(id)}`),
    onRemote: mergeRemote,
  })
  const { saving, savedAt, note, retry } = saveQueue
  const [video, setVideo] = useState(detail.video ?? '')
  const [cover, setCover] = useState(detail.cover ?? '')
  const [coverNote, setCoverNote] = useState(detail.coverNote ?? '')
  const [topics, setTopics] = useState<string[]>(detail.topics ?? [])
  const [location, setLocation] = useState(detail.location ?? '')
  const [uploading, setUploading] = useState(false)
  const [caption, setCaption] = useState(detail.caption ?? '')
  const [title, setTitle] = useState(detail.title)
  const titleRef = useRef(title)
  titleRef.current = title
  const captionRef = useRef(caption)
  captionRef.current = caption
  const videoRef = useRef(video)
  videoRef.current = video
  const coverRef = useRef(cover)
  coverRef.current = cover
  const coverNoteRef = useRef(coverNote)
  coverNoteRef.current = coverNote
  const topicsRef = useRef(topics)
  topicsRef.current = topics
  const locationRef = useRef(location)
  locationRef.current = location
  const [filmRemote, setFilmRemote] = useState<FilmShot & { revision: string } | null>(null)
  const initialFilm = (): FilmShot => ({ title: detail.title, caption: detail.caption ?? '', video: detail.video ?? '', cover: detail.cover ?? '', coverNote: detail.coverNote ?? '', topics: detail.topics ?? [], location: detail.location ?? '' })
  const shotRef = useRef<FilmShot>(initialFilm())
  shotRef.current = { title, caption, video, cover, coverNote, topics, location }
  const restoreFilmRef = useRef<(value: FilmShot) => void>(() => {})
  const history = useEditStack<FilmShot>({
    current: () => shotRef.current,
    same: sameFilm,
    apply: (value) => restoreFilmRef.current(value),
    disabled: saving,
  })
  const [currentSection, setCurrentSection] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const editRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const followPreviewNow = usePreviewFollow(editRef, previewRef)
  const file = filmFile(line, id)
  const [savedShot, setSavedShot] = useState<FilmShot>(initialFilm())
  const savedShotRef = useRef(savedShot)
  const serverBase = useRef<FilmShot>(initialFilm())
  function adoptSavedShot(next: FilmShot) {
    savedShotRef.current = next
    setSavedShot(next)
  }
  const savedVideo = savedShot.video
  const savedCaption = savedShot.caption
  const savedTitle = savedShot.title
  const seenTitle = useRef(savedTitle)
  useEffect(() => {
    if (savedTitle === seenTitle.current) return
    const previous = seenTitle.current
    seenTitle.current = savedTitle
    setTitle((current) => (current === previous || current.trim() === previous ? savedTitle : current))
  }, [savedTitle])
  const revisionsBook = useRevisionBook({
    docKey: `${line}:${id}`,
    server: savedShot,
    current: shotRef.current,
    disabled: saving,
    toText: (value) => labeledText([
      { label: copy.field.title, text: value.title },
      { label: copy.douyin.caption, text: value.caption },
      { label: copy.field.topics, text: value.topics.join(' ') },
      { label: copy.platformField.label.cover, text: value.cover },
      { label: copy.blockUi.figureScript, text: value.coverNote },
      { label: copy.platformField.label.location, text: value.location },
      { label: copy.douyin.cutUrl, text: value.video },
    ]),
    onRestore: restoreFilm,
  })
  const outline = useMemo(() => filmOutline(copy), [copy])
  const unsaved = !sameFilm({ title: title.trim(), caption, video, cover, coverNote, topics, location }, savedShot)
  const exportReady = !saving && !unsaved && Boolean(check?.exportReady)
  useDeskDirty(unsaved)

  async function mergeRemote(next: FilmDetail, allowAutoMerge: boolean) {
    const remote: FilmShot = {
      title: next.title,
      caption: next.caption ?? '',
      video: next.video ?? '',
      cover: next.cover ?? '',
      coverNote: next.coverNote ?? '',
      topics: next.topics ?? [],
      location: next.location ?? '',
    }
    const local = shotRef.current
    const fields = ['title', 'caption', 'video', 'cover', 'coverNote', 'topics', 'location'] as const
    const merged = mergeFields(serverBase.current, local, remote, [...fields])
    if (merged.conflicts.length > 0 || !allowAutoMerge) {
      setFilmRemote({ ...remote, revision: next.revision })
      return 'conflict' as const
    }

    const accepted = advanceFieldBaseline(savedShotRef.current, serverBase.current, local, remote, [...fields])
    serverBase.current = remote
    adoptSavedShot(accepted)
    setFilmRemote(null)
    if (sameFilm(merged.value, local)) return 'merged' as const
    shotRef.current = merged.value
    titleRef.current = merged.value.title
    captionRef.current = merged.value.caption
    videoRef.current = merged.value.video
    coverRef.current = merged.value.cover
    coverNoteRef.current = merged.value.coverNote
    topicsRef.current = merged.value.topics
    locationRef.current = merged.value.location
    history.record(local, merged.value, 'external-merge')
    if (merged.value.title !== local.title) setTitle(merged.value.title)
    if (merged.value.caption !== local.caption) setCaption(merged.value.caption)
    if (merged.value.video !== local.video) setVideo(merged.value.video)
    if (merged.value.cover !== local.cover) setCover(merged.value.cover)
    if (merged.value.coverNote !== local.coverNote) setCoverNote(merged.value.coverNote)
    if (merged.value.topics !== local.topics) setTopics(merged.value.topics)
    if (merged.value.location !== local.location) setLocation(merged.value.location)
    return 'merged' as const
  }

  useEffect(() => {
    void saveQueue.receiveRemote(detail)
    // 只在服务端修订号变化时合并，本地输入不应反复触发远端判断。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.revision])

  useDocOutlineSpy({ sections: outline, scrollRef, onChange: setCurrentSection })

  useEffect(() => {
    followPreviewNow()
  }, [video, followPreviewNow])

  function markFilmSaved(next: FilmDetail, patch: FilmPatch, sent: Partial<FilmShot>) {
    serverBase.current = {
      title: next.title,
      caption: next.caption ?? '',
      video: next.video ?? '',
      cover: next.cover ?? '',
      coverNote: next.coverNote ?? '',
      topics: next.topics ?? [],
      location: next.location ?? '',
    }
    const saved = { ...savedShotRef.current }
    if (patch.title != null && titleRef.current.trim() === sent.title) saved.title = next.title
    if (patch.caption != null && captionRef.current === sent.caption) saved.caption = next.caption ?? ''
    if (patch.video != null && videoRef.current === sent.video) saved.video = next.video ?? ''
    if (patch.cover != null && coverRef.current === sent.cover) saved.cover = next.cover ?? ''
    if (patch.coverNote != null && coverNoteRef.current === sent.coverNote) saved.coverNote = next.coverNote ?? ''
    if (patch.topics != null && sent.topics && topicsRef.current.join('\n') === sent.topics.join('\n')) saved.topics = next.topics ?? []
    if (patch.location != null && locationRef.current === sent.location) saved.location = next.location ?? ''
    adoptSavedShot(saved)
    setFilmRemote(null)
    revisionsBook.markSaved(savedShotRef.current)
    history.close()
  }

  function buildFilmRequest(): SaveRequest<FilmPatch, FilmDetail> | null {
    const patch: FilmPatch = {}
    const nextTitle = titleRef.current.trim()
    const nextCaption = captionRef.current
    const nextVideo = videoRef.current
    const nextCover = coverRef.current
    const nextCoverNote = coverNoteRef.current
    const nextTopics = topicsRef.current
    const nextLocation = locationRef.current
    const fullWrite = saveQueue.fullWriteAfterConflictRef.current
    if (nextTitle && (fullWrite || nextTitle !== savedTitle)) patch.title = nextTitle
    if (fullWrite || nextCaption !== savedCaption) patch.caption = nextCaption
    if (fullWrite || nextVideo !== savedVideo) patch.video = nextVideo
    if (fullWrite || nextCover !== savedShot.cover) patch.cover = nextCover
    if (fullWrite || nextCoverNote !== savedShot.coverNote) patch.coverNote = nextCoverNote
    if (fullWrite || nextLocation !== savedShot.location) patch.location = nextLocation
    if (fullWrite || nextTopics.join('\n') !== savedShot.topics.join('\n')) patch.topics = nextTopics
    if (patch.title == null && patch.caption == null && patch.video == null && patch.cover == null && patch.coverNote == null && patch.topics == null && patch.location == null) return null
    const field = patch.title != null ? copy.field.title : patch.caption != null ? copy.douyin.caption : copy.douyin.cutUrl
    const sent = { title: nextTitle, caption: nextCaption, video: nextVideo, cover: nextCover, coverNote: nextCoverNote, topics: [...nextTopics], location: nextLocation }
    return { patch, label: field, onSaved: (next) => markFilmSaved(next, patch, sent) }
  }

  function save() {
    if (isOverlayBlur()) return
    void saveQueue.saveNow()
  }

  function saveMeta(patch: ShipMetaPatch, field: string) {
    void saveQueue.saveAfterDraft({
      patch,
      label: field,
    })
  }

  function editFilm(patch: Partial<FilmShot>, group: string) {
    const before = shotRef.current
    const after = { ...before, ...patch }
    history.record(before, after, group)
    shotRef.current = after
    if (patch.title != null) { titleRef.current = patch.title; setTitle(patch.title) }
    if (patch.caption != null) { captionRef.current = patch.caption; setCaption(patch.caption) }
    if (patch.video != null) { videoRef.current = patch.video; setVideo(patch.video) }
    if (patch.cover != null) { coverRef.current = patch.cover; setCover(patch.cover) }
    if (patch.coverNote != null) { coverNoteRef.current = patch.coverNote; setCoverNote(patch.coverNote) }
    if (patch.topics != null) { topicsRef.current = patch.topics; setTopics(patch.topics) }
    if (patch.location != null) { locationRef.current = patch.location; setLocation(patch.location) }
    saveQueue.scheduleAutosave()
  }

  function restoreFilm(value: FilmShot) {
    shotRef.current = value
    titleRef.current = value.title
    captionRef.current = value.caption
    videoRef.current = value.video
    coverRef.current = value.cover
    coverNoteRef.current = value.coverNote
    topicsRef.current = value.topics
    locationRef.current = value.location
    setTitle(value.title)
    setCaption(value.caption)
    setVideo(value.video)
    setCover(value.cover)
    setCoverNote(value.coverNote)
    setTopics(value.topics)
    setLocation(value.location)
    saveQueue.scheduleAutosave()
  }

  restoreFilmRef.current = restoreFilm

  async function chooseVideo(file: File | undefined) {
    if (!file) return
    setUploading(true)
    try {
      const uploaded = await uploadMedia(line, id, file, 'video')
      editFilm({ video: uploaded.file }, editGroup(FIELD_ANCHOR.cut))
      const sent = { ...shotRef.current, video: uploaded.file, topics: [...shotRef.current.topics] }
      const saved = await saveQueue.enqueue({
        patch: { video: uploaded.file },
        label: copy.douyin.videoFile,
        onSaved: (next) => markFilmSaved(next, { video: uploaded.file }, sent),
      })
      if (saved && buildFilmRequest()) saveQueue.scheduleAutosave()
    } catch (error) {
      notify(error instanceof Error ? error.message : copy.douyin.uploadFailed)
    } finally {
      setUploading(false)
    }
  }

  function saveCaption() {
    if (caption !== savedCaption) save()
  }

  function saveTitle() {
    const next = title.trim()
    if (!next) {
      setTitle(savedTitle)
      return
    }
    if (next !== title) setTitle(next)
    if (next !== savedTitle) save()
  }

  async function applyStage(stage: Stage) {
    await saveQueue.saveAndStage(async (expectedRevision) => {
      const next = await postJson<FilmDetail>(`${api}/${encodeURIComponent(id)}/stage`, {
        stage,
        expectedRevision,
        clientId: deskClientId,
      })
      const nextCheck = await getJson<Readiness>(`${api}/${encodeURIComponent(id)}/readiness`)
      onSynced(next, nextCheck)
      return next
    })
  }

  async function copyFilm() {
    if (!exportReady) throw new Error(copy.check.blocked)
    await copyText(
      composePublishText({ channel: line, title, body: caption, topics, meta: { location }, formatTopics: formatTopicList }),
      apiText(getLocale(), 'filmEmpty'),
    )
    noteCopied(line, id)
  }

  useDeskCommands({
    copy: copyFilm,
    approve: () => void applyStage('review'),
    preview: onTogglePreview,
    versions: revisionsBook.ui.toggle,
  })

  function pickSection(anchor: string) {
    setCurrentSection(anchor)
    scrollToAnchor(scrollRef.current, anchor)
  }

  function jump(anchor: string) {
    if (editRef.current) focusEdit(editRef.current, anchor)
  }

  return (
    <DeskPanes
      {...deskPaneProps(frame, renderList(<DocOutline label={copy.toc} sections={outline} current={currentSection} onPick={pickSection} />))}
      previewOpen={previewOpen}
      onTogglePreview={onTogglePreview}
      preview={<FilmPreview line={line} id={id} detail={detail} title={title} caption={caption} topics={topics} location={location} onFocusField={jump} paneRef={previewRef} />}
    >
      <div className="pane-doc pane-doc-ship" ref={editRef}>
        <DocHeader
          file={file}
          saving={saving}
          savedAt={savedAt}
          conflict={Boolean(filmRemote)}
          remote={filmRemote ? {
            title: filmRemote.title,
            digest: '',
            blocks: [{ type: 'paragraph', text: [filmRemote.video, filmRemote.caption].filter(Boolean).join('\n') }],
          } satisfies RemoteShot : null}
          local={{
            title,
            digest: '',
            blocks: [{ type: 'paragraph', text: [video, caption].filter(Boolean).join('\n') }],
          } satisfies RemoteShot}
          onLoadRemote={() => {
            if (!filmRemote) return
            const { revision, ...remote } = filmRemote
            serverBase.current = remote
            adoptSavedShot(remote)
            shotRef.current = remote
            setTitle(remote.title)
            setVideo(remote.video)
            setCover(remote.cover)
            setCoverNote(remote.coverNote)
            setTopics(remote.topics)
            setLocation(remote.location)
            setCaption(remote.caption)
            setFilmRemote(null)
            saveQueue.acceptRemote(revision)
            history.reset()
          }}
          onKeepMine={() => {
            if (!filmRemote) return
            const { revision, ...remote } = filmRemote
            serverBase.current = remote
            saveQueue.resolveConflict(revision, true)
            setFilmRemote(null)
          }}
          note={note}
          onRetry={retry}
          onSaveNow={() => void saveQueue.saveNow()}
          history={{
            canUndo: history.canUndo,
            canRedo: history.canRedo,
            onUndo: history.undo,
            onRedo: history.redo,
            disabled: saving,
          }}
          revisions={revisionsBook.ui}
          readiness={check}
          readinessLabel={copy.rail[line]}
          unsaved={unsaved}
          onJump={jump}
          stage={{
            value: detail.stage,
            onChange: (stage) => {
              void applyStage(stage)
            },
            publishedAt: detail.publishedAt,
            behind: detail.publishedBehind,
          }}
          extra={
            <CopyButton
              variant="primary"
              size="md"
              disabled={!exportReady}
              idle={copy.douyin.copyScript}
              onCopy={copyFilm}
            />
          }
          piece={{ line, id, title, api, listPath: `/${line}/films` }}
          previewOpen={previewOpen}
          onTogglePreview={onTogglePreview}
        >
          <div className="ship-scroll" ref={scrollRef}>
          <div className="body-edit">
            <BodyCard name={copy.douyin.videoFile} tone="gray">
              <FieldCard>
                <div className="video-upload-field" data-edit={FIELD_ANCHOR.cut}>
                  <input
                    id={`video-file-${line}-${id}`}
                    ref={videoInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                    disabled={uploading || saving}
                    hidden
                    onChange={(event) => {
                      void chooseVideo(event.target.files?.[0])
                      event.target.value = ''
                    }}
                  />
                  <button type="button" className="secondary-btn video-upload-button" disabled={uploading || saving} onClick={() => videoInputRef.current?.click()}>
                    {uploading ? copy.douyin.uploading : video ? copy.douyin.replaceVideo : copy.douyin.uploadVideo}
                  </button>
                  {video ? <span className="video-file-name">{video}</span> : <span className="muted">{copy.douyin.cutHint}</span>}
                </div>
              </FieldCard>
              {video ? <div className="body-card-foot">
                <Button size="sm" variant="ghost" disabled={uploading || saving} onClick={() => editFilm({ video: '' }, editGroup(FIELD_ANCHOR.cut))}>{copy.douyin.removeVideo}</Button>
              </div> : null}
            </BodyCard>
            <BodyCard name={copy.field.title} tone="head">
              <FieldCard>
                <MarkedField
                  generated={detail.generated}
                  className="ship-input ship-title body-grow"
                  aria-label={copy.field.title}
                  rows={1}
                  value={title}
                  data-edit={HEAD_TITLE}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.key === 'Process') return
                    if (e.key === 'Enter') e.preventDefault()
                  }}
                  onChange={(e) => editFilm({ title: e.target.value.replaceAll('\n', '') }, editGroup(HEAD_TITLE))}
                  onBlur={(e) => {
                    if (isOverlayBlur(e)) return
                    saveTitle()
                  }}
                />
              </FieldCard>
            </BodyCard>
            <BodyCard name={copy.douyin.caption} tone="paragraph">
              <FieldCard>
                <MarkedField
                  generated={detail.generated}
                  className="ship-input body-grow"
                  aria-label={copy.douyin.caption}
                  rows={1}
                  maxLength={VIDEO_CAPTION_MAX}
                  value={caption}
                  data-edit={FIELD_ANCHOR.caption}
                  onChange={(e) => editFilm({ caption: e.target.value }, editGroup(FIELD_ANCHOR.caption))}
                  onBlur={(e) => {
                    if (isOverlayBlur(e)) return
                    saveCaption()
                  }}
                />
                <span className="body-stats muted">{copy.douyin.captionCount([...caption].length, VIDEO_CAPTION_MAX)}</span>
              </FieldCard>
              <p className="muted">{copy.douyin.captionHint}</p>
            </BodyCard>
            <BodyCard name={copy.platformField.label.cover} tone="figure">
              <FieldCard>
                <ImageField
                  line={line}
                  id={id}
                  value={cover}
                  accept={COVER_ACCEPT}
                  ratio="3 / 4"
                  fit="cover"
                  className="image-field-narrow"
                  label={copy.platformField.label.cover}
                  pickLabel={copy.platformField.uploadCover}
                  note={coverNote}
                  notePrefix={`${copy.platformField.label.cover} · `}
                  onNoteChange={(text) => editFilm({ coverNote: text }, editGroup(`${FIELD_ANCHOR.meta}.coverNote`))}
                  onNoteCommit={save}
                  onCopy={() => copyMediaImage(line, id, cover)}
                  onUploaded={(file) => { editFilm({ cover: file }, editGroup(`${FIELD_ANCHOR.meta}.cover`)); save() }}
                  onRemove={() => { editFilm({ cover: '' }, editGroup(`${FIELD_ANCHOR.meta}.cover`)); save() }}
                />
              </FieldCard>
            </BodyCard>
            <section className="publish-settings" aria-labelledby={`film-settings-${line}-${id}`}>
              <h2 className="publish-settings-title" id={`film-settings-${line}-${id}`}>{copy.platformField.settingsGroup}</h2>
              <div className="publish-settings-card">
                <Field.Root className="publish-setting">
                  <Field.Label className="publish-setting-label" htmlFor={`film-topics-${line}-${id}`}>
                    {copy.field.topics}
                  </Field.Label>
                  <div className="publish-setting-control">
                    <ChipInput
                      id={`film-topics-${line}-${id}`}
                      value={topics}
                      ariaLabel={copy.outbox.topics}
                      placeholder={copy.outbox.topicPlaceholder}
                      prefix="#"
                      removeLabel={copy.outbox.removeTopic}
                      dataEdit={FIELD_ANCHOR.topics}
                      onChange={(next) => editFilm({ topics: next }, editGroup(FIELD_ANCHOR.topics))}
                      onBlur={save}
                    />
                  </div>
                </Field.Root>
                <Field.Root className="publish-setting">
                  <Field.Label className="publish-setting-label" htmlFor={`film-location-${line}-${id}`}>
                    {copy.platformField.label.location}
                  </Field.Label>
                  <div className="publish-setting-control">
                    <input
                      id={`film-location-${line}-${id}`}
                      className="ship-input"
                      aria-label={copy.platformField.label.location}
                      value={location}
                      data-edit={`${FIELD_ANCHOR.meta}.location`}
                      placeholder={copy.platformField.placeholder.location}
                      onChange={(event) => editFilm({ location: event.target.value }, editGroup(`${FIELD_ANCHOR.meta}.location`))}
                      onBlur={save}
                    />
                  </div>
                </Field.Root>
              </div>
            </section>
          </div>
          <div data-edit={FIELD_ANCHOR.ship}>
            <ShipPanel line={line} meta={detail} saving={saving} onSave={saveMeta} />
          </div>
          <DocTrail api={api} id={id} channel={line} artifacts={detail.artifacts ?? []} />
          </div>
        </DocHeader>
      </div>
    </DeskPanes>
  )
}

function Films({ line }: { line: VideoLine }) {
  const copy = useCopy()
  const api = `/api/${line}`
  const { id } = useParams()
  const stageFilter = parseListStage(useLocation().search)
  const queryClient = useQueryClient()
  const list = useQuery(filmListQuery<FilmRow>(api))
  const opened = useQuery({ ...filmDocQuery<FilmDetail>(api, id ?? ''), enabled: Boolean(id) })
  const openedCheck = useQuery({ ...filmCheckQuery<Readiness>(api, id ?? ''), enabled: Boolean(id) })
  const preview = useDeskPreview(line)
  const rows = list.data?.items ?? null
  const readErrors = list.data?.readErrors ?? []
  const detail = opened.data?.id === id ? opened.data : null
  const check = detail ? (openedCheck.data ?? null) : null
  const listError = list.isError
  const docError = Boolean(id) && (opened.isError || opened.failureCount > 0 || openedCheck.isError || openedCheck.failureCount > 0)
  const emptyVisible = rows !== null && rows.every((row) => !matchesListStage(row.stage, stageFilter))
  // 整个列表都空时才写标题；只有当前阶段为空时，左栏和中栏都不再重复这句。
  const emptyTitle = rows?.length ? undefined : copy.douyin.emptyList

  function reload() {
    void list.refetch()
    if (id) {
      void opened.refetch()
      void openedCheck.refetch()
    }
  }

  function onSynced(next: FilmDetail, nextCheck: Readiness) {
    queryClient.setQueryData(filmDocQuery<FilmDetail>(api, next.id).queryKey, next)
    queryClient.setQueryData(filmCheckQuery<Readiness>(api, next.id).queryKey, nextCheck)
    queryClient.setQueryData(filmListQuery<FilmRow>(api).queryKey, (current) =>
      current ? {
        ...current,
        items: current.items.map((row) =>
          row.id === next.id
            ? {
                ...row,
                title: next.title,
                stage: next.stage,
                ship: next.ship,
                publishedAt: next.publishedAt,
                revision: next.revision,
                updatedAt: next.updatedAt,
              }
            : row,
        ),
      } : current,
    )
  }

  const hrefFor = (row: FilmRow) => listStageHref(`/${line}/films/${row.id}`, stageFilter)
  const created = useCreateManuscript(api, (filmId) => listStageHref(`/${line}/films/${filmId}`, ''))
  useOpenFirstRow({ rows, id, stageFilter, href: hrefFor })
  useDeskListNav({ rows: rows ?? [], id, stageFilter, href: hrefFor })
  const frame = useChannelDesk({
    line,
    onCreate: () => void created.create(),
    creating: created.creating,
    createError: created.createError,
  })

  const renderList = (outline?: ReactNode) => (
    <DeskList
      rows={rows}
      id={id}
      stageFilter={stageFilter}
      filterPath={`/${line}/films`}
      label={copy.douyin.films}
      href={hrefFor}
      error={listError}
      readErrors={readErrors}
      onRetry={reload}
      onPrefetch={(filmId) =>
        queryClient
          .ensureQueryData({ ...filmDocQuery<FilmDetail>(api, filmId), revalidateIfStale: false })
          .catch(() => undefined)
      }
      outline={outline}
    />
  )

  const panes = (body: ReactNode, pendingPreview = false) => (
    <DeskPageFrame
      frame={frame}
      list={renderList()}
      previewOpen={preview.open}
      onTogglePreview={preview.toggle}
      pending={pendingPreview}
    >
      {body}
    </DeskPageFrame>
  )

  const noDocPane = (body: ReactNode) => (
    <DeskMiddlePane label={copy.douyin.films} previewOpen={preview.open} onTogglePreview={preview.toggle}>
      {body}
    </DeskMiddlePane>
  )

  if (!rows) {
    return panes(noDocPane(listError ? <PageError onRetry={reload} /> : <PageLoading />), true)
  }
  if (docError) return panes(noDocPane(<PageError onRetry={reload} />), true)
  if (!detail) {
    return panes(
      noDocPane(
        id ? (
          <PageLoading />
        ) : emptyVisible ? (
          <DeskEmptyCreate
            title={emptyTitle}
            onCreate={() => void created.create()}
            creating={created.creating}
            createError={created.createError}
          />
        ) : (
          <PageLoading />
        ),
      ),
      Boolean(id) || !emptyVisible,
    )
  }

  return (
    <FilmDoc
      key={`${line}:${detail.id}`}
      line={line}
      id={detail.id}
      detail={detail}
      check={check}
      onSynced={onSynced}
      previewOpen={preview.open}
      onTogglePreview={preview.toggle}
      renderList={renderList}
      frame={frame}
    />
  )
}

type ProductAccount = {
  name: string
  kind: string
  bio: string
  thesis: string
  website: string
  avatar: string
  face: string
  money: string
  comments: string
  registerWhen: string
}

function Account({ line }: { line: VideoLine }) {
  const copy = useCopy()
  const api = `/api/${line}`
  const accountQuery = useQuery(productAccountQuery<ProductAccount>(api))
  const standards = useQuery(lineStandardsQuery(api))
  const account = accountQuery.data ?? null
  const files = standards.data?.files ?? null
  const error = accountQuery.isError || standards.isError

  if (error) {
    return (
      <div className="desk-page">
        <PageError
          onRetry={() => {
            void accountQuery.refetch()
            void standards.refetch()
          }}
        />
      </div>
    )
  }
  if (!account || !files) return <div className="desk-page"><PageLoading /></div>
  return (
    <div className="desk-page w-full max-w-none">
      <h2>{account.name}</h2>
      <p>{account.thesis}</p>
      <p>{account.bio}</p>
      <table>
        <tbody>
          <tr>
            <th>{copy.douyin.avatar}</th>
            <td>{account.avatar}</td>
          </tr>
          <tr>
            <th>{copy.douyin.onCamera}</th>
            <td>{account.face}</td>
          </tr>
          <tr>
            <th>{copy.douyin.monetize}</th>
            <td>{account.money}</td>
          </tr>
          <tr>
            <th>{copy.douyin.link}</th>
            <td>{account.website}</td>
          </tr>
          <tr>
            <th>{copy.douyin.comments}</th>
            <td>{account.comments}</td>
          </tr>
          <tr>
            <th>{copy.douyin.opened}</th>
            <td>{account.registerWhen}</td>
          </tr>
        </tbody>
      </table>
      {files.map((file) => (
        <details key={file.name} open>
          <summary>{file.name}</summary>
          <Markdown text={file.text} />
        </details>
      ))}
    </div>
  )
}

export function VideoDesk({ line }: { line: VideoLine }) {
  const { search } = useLocation()
  const root = `/${line}`
  return (
    <div className="desk-col">
      <Routes>
        <Route path="films/:id" element={<Films line={line} />} />
        <Route path="films" element={<Films line={line} />} />
        <Route path="account" element={<Account line={line} />} />
        <Route path="standards" element={<Standards line={line} />} />
        <Route path="*" element={<Navigate to={`${root}/films${search}`} replace />} />
      </Routes>
    </div>
  )
}
