import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router'
import type { Block } from '../../../src/core/blocks.ts'
import { blocksText, esc, renderMarkdownBlocks, renderZhihuBlocks, renderZhihuStudioBlocks, type MarkdownFigureUrl } from '../../../src/core/blocks.ts'
import { editGroup } from '../../../src/core/editHistory.ts'
import { labeledText } from '../../../src/core/revisions.ts'
import { HEAD_TITLE, PREVIEW_ROLE, previewRolesFor } from '../../../src/core/preview.ts'
import { applyShipPatch, blockCopiesMarkdown, changedShip, isBlockLine, sameShip, type BlockLine } from '../../../src/core/ship.ts'
import { OUTBOX_LINES, type OutboxLine, type PlainLine } from '../../../src/core/outboxRoutes.ts'
import { imageLimits, isImageLine } from '../../../src/core/kindBase.ts'
import { formatXhsTopics } from '../../../src/core/xhsTopics.ts'
import { type Stage } from '../../../src/core/status.ts'
import { ArticleBodyFields, BodyCard } from './ArticleBodyFields'
import { FieldCard } from '../editor/FieldCard.tsx'
import { focusEdit } from '../editor/previewSync.ts'
import { scrollTargetToStart } from '../lib/anchorScroll.ts'
import { DocTrail } from '../editor/DocTrail.tsx'
import type { RemoteShot } from '../editor/RemoteDiff.tsx'
import { MarkedField } from '../editor/MarkedField.tsx'
import { useDocEditor } from '../editor/useDocEditor.ts'
import { useDraftTailFollow, useValuePulse } from '../editor/useDraftReveal.ts'
import { useEditStack } from '../editor/useEditStack.ts'
import { useRevisionBook } from '../editor/useRevisionBook.ts'
import { previewHitFromTarget } from '../editor/previewSync.ts'
import { handlePreviewCodeClick } from '../editor/previewCode.ts'
import { usePreviewFollow } from '../editor/usePreviewFollow.ts'
import { CopyButton } from '../components/CopyButton.tsx'
import { DESK_MARK } from '../components/deskMarks.tsx'
import { TOOL_MARK } from '../components/toolMarks.tsx'
import { PreviewPane } from '../components/PreviewToggle.tsx'
import { isOverlayBlur, useDeskDirty } from '../components/LeaveDirty.tsx'
import { PageError, PageLoading } from '../components/PageState.tsx'
import { copyOf, type StudioCopy } from '../lib/copy/index.ts'
import { outboxFile } from '../lib/labels.ts'
import { fieldCount } from '../lib/fieldCount.ts'
import { useCopy } from '../lib/locale.tsx'
import { useAiDraftSession } from '../lib/aiDraft.ts'
import { listStageHref, matchesListStage, parseListStage, firstWorkRow } from '../lib/queueAttention.ts'
import { usePatchWithCheckMutation } from '../lib/mutations.ts'
import { useManuscriptSave, type SaveRequest } from '../editor/useManuscriptSave.ts'
import { advanceFieldBaseline, mergeFields } from '../editor/manuscriptMerge.ts'
import { ManuscriptStatus, postStatus, textStatus } from '../components/ManuscriptStatus.tsx'
import { copyHtml, copyText, plainFromHtml } from '../lib/shipPng.ts'
import { notifyCopied, type CopyResult } from '../lib/copyFeedback.ts'
import { sspaiFigureFiles, uploadSspaiFigure } from '../lib/sspaiCopy.ts'
import { SspaiCopyDialog, type SspaiCopyState } from '../components/SspaiCopyDialog.tsx'
import { Button } from '../ui/Button'
import { studioScrollKey, useStudioScrollRestoration } from '../lib/scrollRestoration.ts'
import { noteCopied } from '../lib/events.tsx'
import { deskClientId, getJson, loadSspaiLogin, mediaAssetUrl, postJson, type ArtifactInfo, type Readiness, type ShipMeta, type ShipMetaPatch } from '../lib/http.ts'
import { outboxCheckQuery, outboxDocQuery, outboxListQuery, queryClient } from '../lib/query.ts'
import { registerDeskRoute } from '../lib/deskRouteTarget.ts'
import { ShipPanel, shipRevisionRows } from '../components/ShipPanel.tsx'
import { DeskList } from '../desk/DeskList.tsx'
import { DeskMiddlePane, DeskPageFrame } from '../desk/DeskPage.tsx'
import { DeskPanes } from '../desk/DeskPanes.tsx'
import { deskPaneProps, useChannelDesk, type ChannelFrame } from '../desk/useChannelDesk.tsx'
import { DocHeader } from '../desk/DocHeader.tsx'
import { DocOutline } from '../desk/DocOutline.tsx'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { outboxOutline, outboxView, type OutboxView } from '../desk/outboxView.ts'
import { useDeskCommands } from '../desk/useDeskCommands.ts'
import { useDeskPreview } from '../desk/useDeskPreview.ts'
import { useDeskListNav, useOpenFirstRow } from '../desk/useDeskListNav.ts'
import { useCreateManuscript } from '../desk/useCreateManuscript.ts'
import { useDocOutlineSpy } from '../desk/useDocOutline.ts'
import { changedMeta, composeWebPublishText, metaOf, sameList, sameMeta, type PublishMetaShot } from '../lib/publishMeta.ts'
import { titleLabel } from '../lib/platformFields.ts'
import { PublishCoverField, PublishMetaFields, publishMetaRevisionRows, metaLabel } from '../components/PublishMetaFields.tsx'
import { PublishInfoGroup, PublishInfoRow } from '../components/PublishInfo.tsx'
import { IMAGE_ACCEPT, ImageActions, ImageNoteField, ImageThumb, ImageUploadButton } from '../components/ImageField.tsx'
import { ChipInput } from '../components/ChipInput.tsx'
import { copyMediaImage } from '../lib/imageCopy.ts'
import { hasPublishField, platformContent } from '../../../src/core/platformContent.ts'
import { alignImageNotes, postSegmentBody, postSegmentImages, postSegmentTopics, type PostSegment } from '../../../src/core/postSegments.ts'
import { OutboxPreview } from '../editor/OutboxPreview.tsx'
import { BlockPlatformPreview, previewCoverFromFirstFigure } from '../editor/BlockPlatformPreview.tsx'
import { createImageSelection } from '../editor/PostPreview.tsx'

type Row = {
  id: string
  title: string
  stage: Stage
  revision: string
  publishedBehind?: boolean
  publishedAt: string | null
  ship: ShipMeta['ship']
  generated: string[]
  updatedAt: string
}

type PlainDetail = Row & PublishMetaShot & { body: string; segments?: PostSegment[]; images?: string[]; imageNotes?: string[]; topics?: string[]; readiness: Readiness; artifacts?: ArtifactInfo[] }
type ZhihuDetail = Row & PublishMetaShot & { blocks: Block[]; readiness: Readiness; artifacts?: ArtifactInfo[] }

type PlainShot = { title: string; body: string; segments: PostSegment[]; topics: string[]; meta: PublishMetaShot; images: string[]; imageNotes: string[]; ship: ShipMeta['ship'] }
type PlainPatch = ShipMetaPatch & Partial<Omit<PlainShot, 'meta' | 'ship'>> & Partial<PublishMetaShot>

function sameSegments(a: readonly PostSegment[], b: readonly PostSegment[]) {
  return JSON.stringify(a) === JSON.stringify(b)
}
function samePlain(a: PlainShot, b: PlainShot) {
  return a.title === b.title && a.body === b.body && sameSegments(a.segments, b.segments) && sameList(a.topics, b.topics) && sameMeta(a.meta, b.meta) && sameList(a.images, b.images) && sameList(a.imageNotes, b.imageNotes) && sameShip(a.ship, b.ship)
}
function plainShot(value: PlainDetail): PlainShot {
  const images = value.images ?? []
  return { title: value.title, body: value.body, segments: value.segments ?? [], topics: value.topics ?? [], meta: metaOf(value), images, imageNotes: alignImageNotes(value.imageNotes ?? [], images.length), ship: value.ship }
}

type Detail = PlainDetail | ZhihuDetail

// 从其它栏目点进来时，先把列表和第一篇正文取好，过渡直接落到编辑态而不是加载骨架。
for (const line of OUTBOX_LINES) {
  const view = outboxView(line, copyZh())
  registerDeskRoute(`/${line}`, async (href) => {
    const url = new URL(href, window.location.origin)
    if (url.pathname !== `/${line}`) return null
    const list = await queryClient.ensureQueryData(outboxListQuery<Row>(view.api))
    const first = firstWorkRow(list.items, parseListStage(url.search))
    if (!first) return null
    await queryClient.ensureQueryData(outboxDocQuery<Detail>(view.api, first.id))
    return `${view.listTo}/${first.id}${url.search}${url.hash}`
  })
}

/** 预取只关心接口和路径，不需要随语种变化；用中文文案算一次即可。 */
function copyZh(): StudioCopy {
  return copyOf('zh')
}

function ItemDoc({
  spec,
  line,
  id,
  detail,
  check,
  previewOpen,
  onTogglePreview,
  onSynced,
  renderList,
  frame,
}: {
  spec: OutboxView
  line: PlainLine
  id: string
  detail: PlainDetail
  check: Readiness | null
  previewOpen: boolean
  onTogglePreview: () => void
  onSynced: (next: Detail, nextCheck: Readiness) => void
  renderList: (outline?: ReactNode) => ReactNode
  frame: ChannelFrame
}) {
  const copy = useCopy()
  const patchDoc = usePatchWithCheckMutation<PlainDetail, Readiness>(
    `${spec.api}/${encodeURIComponent(id)}`,
    `${spec.api}/${encodeURIComponent(id)}/readiness`,
    onSynced,
  )
  const [title, setTitle] = useState(detail.title)
  const [body, setBody] = useState(detail.body)
  const [segments, setSegments] = useState<PostSegment[]>(detail.segments ?? [])
  const [topics, setTopics] = useState<string[]>(detail.topics ?? [])
  const [meta, setMeta] = useState<PublishMetaShot>(() => metaOf(detail))
  const [imageFiles, setImageFiles] = useState<string[]>(detail.images ?? [])
  const [imageNotes, setImageNotes] = useState<string[]>(() => plainShot(detail).imageNotes)
  const [ship, setShip] = useState<ShipMeta['ship']>(detail.ship)
  const titleRef = useRef(title)
  titleRef.current = title
  const bodyRef = useRef(body)
  bodyRef.current = body
  const segmentsRef = useRef(segments)
  segmentsRef.current = segments
  const topicsRef = useRef(topics)
  topicsRef.current = topics
  const metaRef = useRef(meta)
  metaRef.current = meta
  const imageFilesRef = useRef(imageFiles)
  imageFilesRef.current = imageFiles
  const imageNotesRef = useRef(imageNotes)
  imageNotesRef.current = imageNotes
  const shipRef = useRef(ship)
  shipRef.current = ship
  const [adoptedShot, setAdoptedShot] = useState<PlainShot>(plainShot(detail))
  const adopted = useRef(adoptedShot)
  const serverBase = useRef<PlainShot>(plainShot(detail))
  function adoptPlainShot(next: PlainShot) {
    adopted.current = next
    setAdoptedShot(next)
  }
  const [remotePlain, setRemotePlain] = useState<(PlainShot & { revision: string }) | null>(null)
  const saveQueue = useManuscriptSave<PlainPatch, PlainDetail>({
    revision: detail.revision,
    updatedAt: detail.updatedAt,
    send: async (patch, expectedRevision) => {
      const { detail: next } = await patchDoc.mutateAsync({ ...patch, expectedRevision, clientId: deskClientId })
      return next
    },
    buildCurrent: () => buildPlainRequest(),
    reload: () => getJson<PlainDetail>(`${spec.api}/${encodeURIComponent(id)}`),
    onRemote: mergeRemote,
  })
  const { saving, savedAt, note, retry } = saveQueue
  const shotRef = useRef<PlainShot>(plainShot(detail))
  shotRef.current = { title, body, segments, topics, meta, images: imageFiles, imageNotes, ship }
  const restorePlainRef = useRef<(value: PlainShot) => void>(() => {})
  const history = useEditStack<PlainShot>({
    current: () => shotRef.current,
    same: samePlain,
    apply: (value) => restorePlainRef.current(value),
    disabled: saving,
  })
  const revisionsBook = useRevisionBook({
    docKey: `${line}:${id}`,
    server: adopted.current,
    current: { title, body, segments, topics, meta, images: imageFiles, imageNotes, ship },
    disabled: saving,
    toText: (value) =>
      labeledText([
        { label: copy.field.title, text: value.title },
        { label: copy.field.body, text: line === 'jike' ? value.segments.map((segment) => segment.type === 'text' ? segment.text : segment.type === 'topic' ? `#${segment.topic}` : `[${segment.file}]`).join('\n') : value.body },
        { label: copy.field.topics, text: line === 'jike' ? '' : value.topics.join(' ') },
        ...value.imageNotes.flatMap((note, index) => note.trim() ? [{ label: copy.outbox.imageN(index + 1), text: note }] : []),
        ...publishMetaRevisionRows(value.meta, copy),
        ...shipRevisionRows(value.ship, copy),
      ]),
    onRestore: (value) => {
      restorePlain(value)
    },
  })
  const [currentSection, setCurrentSection] = useState('')
  const bodyInputRef = useRef<HTMLTextAreaElement>(null)
  const file = outboxFile(line, id)
  const scrollRef = useStudioScrollRestoration(studioScrollKey(`outbox-${line}`, id))
  const aiRunning = useAiDraftSession(line, id)?.phase === 'running'
  const titlePulse = useValuePulse(title, aiRunning)
  const bodyPulse = useValuePulse(body, aiRunning)
  useDraftTailFollow(scrollRef, `${line}:${id}`, bodyPulse)
  const editRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const topicsChanged = !sameList(topics, adopted.current.topics)
  const segmentsChanged = !sameSegments(segments, adopted.current.segments)
  const metaChanged = !sameMeta(meta, adopted.current.meta)
  const shipChanged = !sameShip(ship, adopted.current.ship)
  const imagesChanged = !sameList(imageFiles, adopted.current.images) || !sameList(imageNotes, adopted.current.imageNotes)
  const dirty = title !== adopted.current.title || body !== adopted.current.body || (line === 'jike' ? segmentsChanged : topicsChanged || imagesChanged) || metaChanged || shipChanged
  const images = line === 'jike' ? postSegmentImages(segments) : imageFiles
  const image = isImageLine(line) ? imageLimits(line) : null
  const isPost = platformContent(line)?.shape === 'post'
  const isSegmentedPost = line === 'jike'
  const isPlainPost = isPost && !isSegmentedPost
  const imageField = hasPublishField(line, 'images')
  const titleCount = [...title].length
  const noteImage = (name: string) => mediaAssetUrl(line, id, name)
  const [imageSelection] = useState(createImageSelection)
  const [noteIndex, setNoteIndex] = useState(0)
  const currentNote = Math.min(noteIndex, Math.max(0, images.length - 1))
  const imageFocusRef = useRef(FIELD_ANCHOR.images)
  usePreviewFollow(editRef, previewRef, imageFocusRef)
  useEffect(() => {
    const next = Math.min(imageSelection.getSnapshot(), Math.max(0, images.length - 1))
    if (next === imageSelection.getSnapshot()) return
    imageSelection.setIndex(next)
    const track = previewRef.current?.querySelector<HTMLElement>('.image-carousel-track')
    track?.scrollTo({ left: next * track.clientWidth })
  }, [images.length, imageSelection])
  const previewImages = images.map((file) => ({ file, url: noteImage(file) }))
  function selectPreviewImage(index: number) {
    setNoteIndex(index)
    imageSelection.setIndex(index)
    const track = previewRef.current?.querySelector<HTMLElement>('.image-carousel-track')
    track?.scrollTo({ left: index * (track?.clientWidth ?? 0), behavior: 'smooth' })
  }
  function revealImageEditor(index: number) {
    const root = editRef.current
    const target = root?.querySelector<HTMLElement>(`[data-image-edit-index="${index}"]`)
    target?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    target?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  }
  const readiness = check ?? detail.readiness
  const exportReady = !dirty && !saving && readiness.exportReady
  const outline = spec.outline ?? []
  useDeskDirty(dirty)
  const jumpToSection = useDocOutlineSpy({ sections: outline, scrollRef, onChange: setCurrentSection })

  async function mergeRemote(next: PlainDetail, allowAutoMerge: boolean) {
    const remote = plainShot(next)
    const local = shotRef.current
    const fields = line === 'jike'
      ? ['title', 'segments', 'meta', 'ship'] as const
      : ['title', 'body', 'topics', 'meta', 'images', 'imageNotes', 'ship'] as const
    const merged = mergeFields(serverBase.current, local, remote, [...fields])
    if (merged.conflicts.length > 0 || !allowAutoMerge) {
      setRemotePlain({ ...remote, revision: next.revision })
      return 'conflict' as const
    }

    const withDerived = (value: PlainShot): PlainShot => (
      line === 'jike'
        ? { ...value, body: postSegmentBody(value.segments), topics: postSegmentTopics(value.segments), images: postSegmentImages(value.segments) }
        : value
    )
    const mergedValue = withDerived(merged.value)
    const accepted = withDerived(advanceFieldBaseline(adopted.current, serverBase.current, local, remote, [...fields]))
    serverBase.current = remote
    adoptPlainShot(accepted)
    setRemotePlain(null)
    if (samePlain(mergedValue, local)) return 'merged' as const
    applyMergedPlain(local, mergedValue)
    return 'merged' as const
  }

  function applyPlainState(next: PlainShot) {
    titleRef.current = next.title
    bodyRef.current = next.body
    segmentsRef.current = next.segments
    topicsRef.current = next.topics
    metaRef.current = next.meta
    imageFilesRef.current = next.images
    imageNotesRef.current = next.imageNotes
    shipRef.current = next.ship
    shotRef.current = next
    setTitle(next.title)
    setBody(next.body)
    setSegments(next.segments)
    setTopics(next.topics)
    setMeta(next.meta)
    setImageFiles(next.images)
    setImageNotes(next.imageNotes)
    setShip(next.ship)
  }

  function applyMergedPlain(previous: PlainShot, next: PlainShot) {
    history.record(previous, next, 'external-merge')
    applyPlainState(next)
  }

  const receiveRemote = saveQueue.receiveRemote

  useEffect(() => {
    // 本地输入只改组件状态，不会更换 detail；相同修订号由保存队列直接忽略。
    void receiveRemote(detail)
  }, [detail, receiveRemote])

  function markPlainSaved(next: PlainDetail, patch: PlainPatch, sent: Partial<PlainShot>) {
    serverBase.current = plainShot(next)
    const saved: PlainShot = { ...adopted.current, meta: { ...adopted.current.meta, tags: [...adopted.current.meta.tags] }, imageNotes: [...adopted.current.imageNotes] }
    if (patch.title != null && titleRef.current.trim() === sent.title) saved.title = next.title
    if (patch.body != null && bodyRef.current === sent.body) saved.body = next.body
    if (patch.segments != null && sameSegments(segmentsRef.current, patch.segments)) {
      saved.segments = next.segments ?? []
      saved.body = next.body
      saved.images = next.images ?? []
      saved.imageNotes = next.imageNotes ?? []
      saved.topics = next.topics ?? []
    }
    if (patch.topics != null && sent.topics && sameList(topicsRef.current, sent.topics)) {
      saved.topics = next.topics ?? []
    }
    if (sent.meta && sameMeta(metaRef.current, sent.meta)) saved.meta = metaOf(next)
    if (patch.images != null && sameList(imageFilesRef.current, patch.images)) {
      saved.images = next.images ?? []
      saved.imageNotes = next.imageNotes ?? []
    }
    if (patch.imageNotes != null && sameList(imageNotesRef.current, patch.imageNotes)) saved.imageNotes = next.imageNotes ?? []
    if (patch.ship != null) saved.ship = next.ship
    adoptPlainShot(saved)
    setRemotePlain(null)
    revisionsBook.markSaved(saved)
    history.close()
  }

  function buildPlainRequest(): SaveRequest<PlainPatch, PlainDetail> | null {
    const patch: PlainPatch = {}
    const currentTitle = titleRef.current.trim()
    const currentBody = bodyRef.current
    const currentSegments = segmentsRef.current
    const currentTopics = topicsRef.current
    const currentMeta = metaRef.current
    const currentImages = imageFilesRef.current
    const currentImageNotes = imageNotesRef.current
    const currentShip = shipRef.current
    const fullWrite = saveQueue.fullWriteAfterConflictRef.current
    if (currentTitle && (fullWrite || currentTitle !== adopted.current.title)) patch.title = currentTitle
    if (line === 'jike') {
      if (fullWrite || !sameSegments(currentSegments, adopted.current.segments)) patch.segments = currentSegments
    } else {
      if (fullWrite || currentBody !== adopted.current.body) patch.body = currentBody
      if (fullWrite || !sameList(currentTopics, adopted.current.topics)) patch.topics = currentTopics
      if (fullWrite || !sameList(currentImages, adopted.current.images)) patch.images = currentImages
      if (fullWrite || !sameList(currentImageNotes, adopted.current.imageNotes)) patch.imageNotes = currentImageNotes
    }
    const metaPatch = changedMeta(adopted.current.meta, currentMeta)
    const metaChanged = Object.keys(metaPatch).length > 0
    if (metaChanged) Object.assign(patch, metaPatch)
    const shipPatch = changedShip(adopted.current.ship, currentShip)
    const shipChanged = shipPatch != null
    if (shipChanged) patch.ship = shipPatch
    if (patch.title == null && patch.body == null && patch.segments == null && patch.topics == null && patch.images == null && patch.imageNotes == null && !metaChanged && !shipChanged) return null
    const field = patch.title != null
      ? copy.field.title
      : patch.body != null || patch.segments != null
        ? copy.field.body
        : patch.topics != null || patch.images != null || patch.imageNotes != null || metaChanged
          ? copy.field.topics
          : copy.ship.record
    const sent = { title: currentTitle, body: currentBody, segments: currentSegments, topics: [...currentTopics], images: [...currentImages], imageNotes: [...currentImageNotes], meta: { ...currentMeta, tags: [...currentMeta.tags] }, ship: currentShip }
    return { patch, label: field, onSaved: (next) => markPlainSaved(next, patch, sent) }
  }

  function save() {
    if (isOverlayBlur()) return
    void saveQueue.saveNow()
  }

  function editPlain(patch: Partial<PlainShot>, group: string) {
    const before = shotRef.current
    const after = { ...before, ...patch }
    history.record(before, after, group)
    shotRef.current = after
    titleRef.current = after.title
    bodyRef.current = after.body
    segmentsRef.current = after.segments
    topicsRef.current = after.topics
    metaRef.current = after.meta
    imageFilesRef.current = after.images
    imageNotesRef.current = after.imageNotes
    shipRef.current = after.ship
    if (patch.title != null) setTitle(patch.title)
    if (patch.body != null) setBody(patch.body)
    if (patch.segments) setSegments(patch.segments)
    if (patch.topics) setTopics(patch.topics)
    if (patch.images) setImageFiles(patch.images)
    if (patch.imageNotes) setImageNotes(patch.imageNotes)
    if (patch.meta) setMeta(patch.meta)
    if (patch.ship) setShip(patch.ship)
  }

  function restorePlain(value: PlainShot) {
    applyPlainState(value)
    saveQueue.scheduleAutosave()
  }

  restorePlainRef.current = restorePlain

  function scheduleAutosave() {
    saveQueue.scheduleAutosave()
  }

  async function applyStage(stage: Stage) {
    await saveQueue.saveAndStage(async (expectedRevision) => {
      const next = await postJson<PlainDetail>(`${spec.api}/${encodeURIComponent(id)}/stage`, {
        stage,
        expectedRevision,
        clientId: deskClientId,
      })
      const nextCheck = await getJson<Readiness>(`${spec.api}/${encodeURIComponent(id)}/readiness`)
      onSynced(next, nextCheck)
      return next
    })
  }

  useDeskCommands({
    copy: async () => {
      if (!exportReady) throw new Error(copy.check.blocked)
      await copyText(copyInput())
      noteCopied(line, detail.id)
    },
    approve: () => void applyStage('review'),
    preview: onTogglePreview,
    versions: revisionsBook.ui.toggle,
  })

  // 标题与正文和其他产线共用同一张字段卡片。平台只换字段内容与限额，不再各写一套字段外壳。
  function fieldCopy(value: string, label: string) {
    return (
      <CopyButton
        variant="bare"
        size="sm"
        className="body-copy h-6 min-h-6 rounded-sm px-1.75"
        disabled={!exportReady || !value.trim()}
        idle={copy.copy}
        ariaLabel={label}
        title={label}
        onCopy={async () => {
          await copyText(value)
        }}
      />
    )
  }

  const titleField = (
    <BodyCard
      name={isPost ? copy.outbox.manageName : metaLabel(copy, titleLabel(line))}
      tone={isPost ? 'gray' : 'head'}
      updated={titlePulse}
      count={image ? fieldCount(titleCount, image.titleMax) : undefined}
      countOver={image ? titleCount > image.titleMax : false}
    >
      <FieldCard tools={image ? fieldCopy(title, copy.outbox.copyTitle) : undefined}>
        <MarkedField
          generated={detail.generated}
          className={`ship-input${isPost ? ' post-manage-name' : ' ship-title'} body-grow`}
          aria-label={metaLabel(copy, titleLabel(line))}
          value={title}
          rows={1}
          maxLength={image ? image.titleMax : undefined}
          data-edit={HEAD_TITLE}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.key === 'Process') return
            if (e.key === 'Enter') e.preventDefault()
          }}
          onChange={(e) => {
            editPlain({ title: e.target.value.replaceAll('\n', '') }, editGroup(HEAD_TITLE))
            scheduleAutosave()
          }}
          onBlur={(e) => {
            if (isOverlayBlur(e)) return
            if (title.trim() && title !== adopted.current.title) save()
          }}
        />
      </FieldCard>
    </BodyCard>
  )

  function updateSegments(next: PostSegment[], group = editGroup(FIELD_ANCHOR.body), autoSave = true) {
    const nextBody = postSegmentBody(next)
    const nextTopics = postSegmentTopics(next)
    const nextImages = postSegmentImages(next)
    editPlain({ segments: next, body: nextBody, topics: nextTopics, images: nextImages }, group)
    if (autoSave && next.every((segment) => segment.type !== 'topic' || segment.topic.trim())) scheduleAutosave()
  }

  function finishTopicEdit(index: number) {
    if (!segments[index] || segments[index]?.type !== 'topic') return
    if (!segments[index].topic.trim()) updateSegments(segments.filter((_, i) => i !== index), 'segment-topic')
    save()
  }

  function moveSegment(index: number, offset: -1 | 1) {
    const target = index + offset
    if (target < 0 || target >= segments.length) return
    const next = [...segments]
    ;[next[index], next[target]] = [next[target]!, next[index]!]
    updateSegments(next, 'segment-order')
  }

  function insertSegmentMention(index: number) {
    const segment = segments[index]
    if (!segment || segment.type !== 'text') return
    const row = scrollRef.current?.querySelector(`[data-segment-index="${index}"]`)
    const input = row?.querySelector('textarea')
    const start = input?.selectionStart ?? segment.text.length
    const end = input?.selectionEnd ?? start
    const nextText = `${segment.text.slice(0, start)}@${segment.text.slice(end)}`
    updateSegments(segments.map((item, i) => i === index && item.type === 'text' ? { ...item, text: nextText } : item))
    requestAnimationFrame(() => {
      input?.focus()
      const cursor = start + 1
      input?.setSelectionRange(cursor, cursor)
    })
  }

  function uploadSegmentImages(files: string[]) {
    updateSegments([...segments, ...files.map((file): PostSegment => ({ type: 'image', file }))], editGroup(FIELD_ANCHOR.images))
    void saveQueue.saveNow()
  }

  function copyInput() {
    return composeWebPublishText({ line, title, body: line === 'jike' ? '' : body, segments: line === 'jike' ? segments : undefined, topics, meta, formatTopics: formatXhsTopics, declaration: copy.platformField.declaration.find((option) => option.value === meta.declaration)?.label })
  }

  const bodyMax = image?.bodyMax ?? null
  const bodyCount = [...(line === 'jike' ? postSegmentBody(segments) : body)].length

  function editBody(next: string) {
    editPlain({ body: next }, editGroup(FIELD_ANCHOR.body))
    scheduleAutosave()
  }

  function insertPostText(kind: 'topic' | 'mention') {
    const input = bodyInputRef.current
    const start = input?.selectionStart ?? body.length
    const end = input?.selectionEnd ?? start
    const selected = body.slice(start, end).replace(/^[@#]+|#+$/g, '')
    const marker = kind === 'topic' ? '#' : '@'
    const closing = kind === 'topic' && line === 'weibo' ? '#' : ''
    const token = `${marker}${selected}${closing}`
    const next = body.slice(0, start) + token + body.slice(end)
    const cursor = !selected && kind === 'topic' ? start + 1 : start + token.length
    editBody(next)
    requestAnimationFrame(() => {
      if (!input) return
      input.focus()
      input.setSelectionRange(cursor, cursor)
    })
  }

  const plainBodyField = (
    <BodyCard
      name={isPlainPost ? '' : copy.field.body}
      tone="paragraph"
      updated={bodyPulse}
      count={bodyMax != null && !isPost ? fieldCount(bodyCount, bodyMax) : undefined}
      countOver={bodyMax != null && !isPost && bodyCount > bodyMax}
    >
      <FieldCard tools={image ? fieldCopy(body, copy.outbox.copyBodyText) : undefined}>
        {isPlainPost ? (
          <div className="post-composer" data-edit={FIELD_ANCHOR.body}>
            <MarkedField
              ref={bodyInputRef}
              generated={detail.generated}
              className="ship-input body-grow"
              aria-label={copy.field.body}
              placeholder={copy.outbox.postPlaceholder}
              rows={5}
              value={body}
              onChange={(e) => editBody(e.target.value)}
              onBlur={(e) => {
                if (isOverlayBlur(e)) return
                if (body !== adopted.current.body) save()
              }}
            />
            {images.length > 0 ? (
              <>
                <div className="xhs-thumbs post-thumbs" data-edit={FIELD_ANCHOR.images}>
                  {images.map((name, index) => (
                    <ImageThumb
                      key={`${name}-${index}`}
                      index={index}
                      src={noteImage(name)}
                      selection={imageSelection}
                      label={copy.outbox.viewImageN(index + 1)}
                      coverLabel={copy.outbox.imageN(index + 1)}
                      imageLabel={copy.outbox.postImageN(index + 1)}
                      showLabel={false}
                      onSelect={() => selectPreviewImage(index)}
                      actions={
                        <ImageActions
                          className="xhs-thumb-actions"
                          line={line}
                          id={id}
                          file={name}
                          accept={IMAGE_ACCEPT}
                          onUploaded={(file) => replaceImage(index, file)}
                          onCopy={() => copyMediaImage(line, id, name)}
                          copyDisabled={!exportReady}
                          onRemove={() => removeImage(index)}
                          removeLabel={copy.imageEdit.remove}
                        />
                      }
                    />
                  ))}
                </div>
                <ImageNoteField
                  className="post-image-note"
                  value={imageNotes[currentNote] ?? ''}
                  prefix={`${copy.outbox.imageN(currentNote + 1)} · `}
                  onChange={(text) => editImageNote(currentNote, text)}
                  onCommit={save}
                />
              </>
            ) : null}
            <div className="post-composer-tools" role="toolbar" aria-label={copy.outbox.postTools}>
              <ImageUploadButton line={line} id={id} onUploaded={uploadImages} variant="ghost" />
              <Button size="sm" variant="ghost" aria-label={copy.outbox.insertTopic} onMouseDown={(event) => event.preventDefault()} onClick={() => insertPostText('topic')}>
                <DESK_MARK.hash className="size-3.5" aria-hidden />
                {copy.outbox.insertTopic}
              </Button>
              <Button size="sm" variant="ghost" aria-label={copy.outbox.insertMention} onMouseDown={(event) => event.preventDefault()} onClick={() => insertPostText('mention')}>
                <DESK_MARK.at className="size-3.5" aria-hidden />
                {copy.outbox.insertMention}
              </Button>
            </div>
          </div>
        ) : (
          <MarkedField
            ref={bodyInputRef}
            generated={detail.generated}
            className="ship-input body-grow"
            aria-label={copy.field.body}
            rows={1}
            value={body}
            data-edit={FIELD_ANCHOR.body}
            onChange={(e) => editBody(e.target.value)}
            onBlur={(e) => {
              if (isOverlayBlur(e)) return
              if (body !== adopted.current.body) save()
            }}
          />
        )}
      </FieldCard>
    </BodyCard>
  )

  const bodyField = line === 'jike' ? (
    <BodyCard name={copy.outbox.segments} tone="paragraph" updated={bodyPulse}>
      <FieldCard>
        <div className="segment-editor" data-edit={FIELD_ANCHOR.body}>
          {segments.map((segment, index) => {
            const controls = (mention: boolean) => (
              <div className="segment-controls">
                {mention ? (
                  <button
                    type="button"
                    className="icon-btn segment-mention"
                    aria-label={`${copy.outbox.insertMention} ${index + 1}`}
                    title={copy.outbox.insertMention}
                    onClick={() => insertSegmentMention(index)}
                  >
                    <DESK_MARK.at className="size-3.5" aria-hidden />
                  </button>
                ) : null}
                <button type="button" className="icon-btn" aria-label={copy.outbox.moveSegmentUp} disabled={index === 0} onClick={() => moveSegment(index, -1)}><TOOL_MARK.moveUp className="size-3.5" aria-hidden /></button>
                <button type="button" className="icon-btn" aria-label={copy.outbox.moveSegmentDown} disabled={index === segments.length - 1} onClick={() => moveSegment(index, 1)}><TOOL_MARK.moveDown className="size-3.5" aria-hidden /></button>
                <button type="button" className="icon-btn" aria-label={copy.outbox.removeSegment} onClick={() => updateSegments(segments.filter((_, i) => i !== index))}><DESK_MARK.close className="size-3.5" aria-hidden /></button>
              </div>
            )
            if (segment.type === 'text') return (
              <div className="segment-row" key={`text-${index}`} data-segment-index={index}>
                <MarkedField
                  generated={detail.generated}
                  className="ship-input body-grow"
                  aria-label={`${copy.outbox.textSegment} ${index + 1}`}
                  rows={2}
                  value={segment.text}
                  onChange={(event) => updateSegments(segments.map((item, i) => i === index && item.type === 'text' ? { ...item, text: event.target.value } : item))}
                  onBlur={save}
                />
                {controls(true)}
              </div>
            )
            if (segment.type === 'topic') return (
              <div className="segment-row" key={`topic-${index}`} data-segment-index={index}>
                <div className="topic-chips">
                  <span className="topic-chip">#{segment.topic}</span>
                  <input
                    className="topic-chip-input"
                    aria-label={`${copy.outbox.topicSegment} ${index + 1}`}
                    value={segment.topic}
                    onChange={(event) => updateSegments(segments.map((item, i) => i === index && item.type === 'topic' ? { ...item, topic: event.target.value.replace(/^#/, '') } : item))}
                    onBlur={() => finishTopicEdit(index)}
                  />
                </div>
                {controls(false)}
              </div>
            )
            return (
              <div className="segment-row segment-row-image" key={`image-${index}`} data-segment-index={index} data-image-edit-index={postSegmentImages(segments).indexOf(segment.file)}>
                <div className="segment-media">
                  <img className="segment-image-preview" src={noteImage(segment.file)} alt={segment.file} />
                  <ImageActions
                    line={line}
                    id={id}
                    file={segment.file}
                    accept={IMAGE_ACCEPT}
                    leading={
                      <>
                        <button type="button" className="icon-btn" aria-label={copy.outbox.moveSegmentUp} title={copy.outbox.moveSegmentUp} disabled={index === 0} onClick={() => moveSegment(index, -1)}><TOOL_MARK.moveUp aria-hidden /></button>
                        <button type="button" className="icon-btn" aria-label={copy.outbox.moveSegmentDown} title={copy.outbox.moveSegmentDown} disabled={index === segments.length - 1} onClick={() => moveSegment(index, 1)}><TOOL_MARK.moveDown aria-hidden /></button>
                      </>
                    }
                    onUploaded={(file) => updateSegments(segments.map((item, i) => i === index && item.type === 'image' ? { ...item, file } : item), editGroup(FIELD_ANCHOR.images))}
                    onCopy={() => copyMediaImage(line, id, segment.file)}
                    copyDisabled={!exportReady}
                    onRemove={() => updateSegments(segments.filter((_, i) => i !== index), editGroup(FIELD_ANCHOR.images))}
                    removeLabel={copy.imageEdit.removeImage}
                  />
                </div>
                <ImageNoteField
                  className="segment-note"
                  value={segment.note ?? ''}
                  onChange={(note) => updateSegments(segments.map((item, i) => i === index && item.type === 'image' ? { ...item, note } : item), 'segment-note', false)}
                  onCommit={save}
                />
              </div>
            )
          })}
          <div className="segment-add-actions">
            <Button size="sm" onClick={() => updateSegments([...segments, { type: 'text', text: '' }])}>{copy.outbox.addText}</Button>
            <Button size="sm" onClick={() => updateSegments([...segments, { type: 'topic', topic: '' }], 'segment-topic', false)}>{copy.outbox.addTopic}</Button>
            <ImageUploadButton line={line} id={id} onUploaded={uploadSegmentImages} />
          </div>
        </div>
      </FieldCard>
    </BodyCard>
  ) : plainBodyField

  function changeImages(next: string[], nextNotes: string[]) {
    editPlain({ images: next, imageNotes: alignImageNotes(nextNotes, next.length) }, editGroup(FIELD_ANCHOR.images))
    void saveQueue.saveNow()
  }

  function uploadImages(files: string[]) {
    const current = imageFilesRef.current
    const notes = imageNotesRef.current
    changeImages([...current, ...files], [...alignImageNotes(notes, current.length), ...files.map(() => '')])
  }

  function removeImage(index: number) {
    const current = imageFilesRef.current
    const notes = alignImageNotes(imageNotesRef.current, current.length)
    changeImages(current.filter((_, i) => i !== index), notes.filter((_, i) => i !== index))
  }

  function replaceImage(index: number, file: string) {
    changeImages(imageFilesRef.current.map((name, i) => (i === index ? file : name)), alignImageNotes(imageNotesRef.current, imageFilesRef.current.length))
  }

  function editImageNote(index: number, text: string) {
    const current = imageFilesRef.current
    const notes = alignImageNotes(imageNotesRef.current, current.length)
    notes[index] = text
    editPlain({ imageNotes: notes }, editGroup(`${FIELD_ANCHOR.images}.note.${index}`))
  }


  const preview = (
    <OutboxPreview
      line={line}
      title={title}
      body={body}
      segments={line === 'jike' ? segments : undefined}
      topics={topics}
      images={previewImages}
      imageSelection={imageSelection}
      onRevealImage={revealImageEditor}
      noTitle={copy.noTitle}
      emptyBody={copy.emptyParen}
      noteImagesLabel={copy.outbox.images}
      publishedAt={detail.publishedAt}
    />
  )

  const publishMetaFields = (
    <PublishMetaFields
      line={line}
      id={id}
      meta={meta}
      onChange={(next, anchor) => {
        const resolved = typeof next === 'function' ? next(metaRef.current) : next
        editPlain({ meta: resolved }, editGroup(anchor ?? FIELD_ANCHOR.meta))
        scheduleAutosave()
      }}
      onSave={save}
    />
  )

  return (
    <>
      <DeskPanes
        {...deskPaneProps(frame, renderList(<DocOutline label={copy.toc} sections={outline} current={currentSection} onPick={jumpToSection} />))}
        previewOpen={previewOpen}
        onTogglePreview={onTogglePreview}
        preview={<PreviewPane paneRef={previewRef} onClick={(event) => {
          const hit = previewHitFromTarget(event.target)
          const anchor = hit?.getAttribute('data-preview') ?? (event.target instanceof Element ? event.target.closest('[data-preview]')?.getAttribute('data-preview') : '')
          if (!anchor) return
          const imageMatch = /^field\.images\.(\d+)$/.exec(anchor)
          if (imageMatch) {
            revealImageEditor(Number(imageMatch[1]))
            return
          }
          const targetAnchor = anchor.split('.').slice(0, 2).join('.')
          const target = editRef.current?.querySelector<HTMLElement>(`[data-edit="${CSS.escape(targetAnchor)}"]`) ??
            editRef.current?.querySelector<HTMLElement>(`[data-edit="${CSS.escape(anchor)}"]`)
          const scroller = editRef.current?.querySelector<HTMLElement>('.ship-scroll')
          if (scroller && target) scrollTargetToStart(scroller, target)
          target?.focus?.({ preventScroll: true })
        }}>{preview}</PreviewPane>}
      >
        <div className="pane-doc pane-doc-ship" ref={editRef}>
          <DocHeader
            file={file}
            saving={saving}
            savedAt={savedAt}
            conflict={Boolean(remotePlain)}
            outline={{ sections: outline, current: currentSection, onPick: jumpToSection }}
            remote={remotePlain ? {
              ...remotePlain,
              digest: '',
              blocks: [{ type: 'paragraph', text: [remotePlain.body, remotePlain.topics.join(' ')].filter(Boolean).join('\n') }],
            } satisfies RemoteShot : null}
            local={{
              title,
              digest: '',
              blocks: [{ type: 'paragraph', text: [body, topics.join(' ')].filter(Boolean).join('\n') }],
            } satisfies RemoteShot}
            onLoadRemote={() => {
              if (!remotePlain) return
              const adoptedRemote: PlainShot = { ...remotePlain }
              serverBase.current = adoptedRemote
              adoptPlainShot(adoptedRemote)
              applyPlainState(adoptedRemote)
              setRemotePlain(null)
              saveQueue.acceptRemote(remotePlain.revision)
              history.reset()
            }}
            onKeepMine={() => {
              if (!remotePlain) return
              serverBase.current = { ...remotePlain }
              saveQueue.resolveConflict(remotePlain.revision, true)
              setRemotePlain(null)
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
            readiness={readiness}
            readinessLabel={copy.rail[line]}
            unsaved={dirty}
            onJump={(anchor) => {
              if (editRef.current) focusEdit(editRef.current, anchor)
            }}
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
                disabled={!exportReady || !body.trim()}
                idle={copy.copyFull}
                onCopy={async () => {
                  await copyText(copyInput())
                  noteCopied(line, detail.id)
                }}
              />
            }
            footer={
              <ManuscriptStatus
                segments={isPost || image ? postStatus(copy, bodyCount, images.length) : textStatus(copy, bodyCount)}
              />
            }
            piece={{ line, id: detail.id, title, api: spec.api, listPath: spec.listTo }}
            previewOpen={previewOpen}
            onTogglePreview={onTogglePreview}
          >
            <div className="ship-scroll scroll-fade-y" ref={scrollRef}>
            {isPlainPost ? (
              <div className="body-edit post-edit">
                {bodyField}
                {titleField}
                {publishMetaFields}
              </div>
            ) : imageField ? (
              <div className="body-edit">
                <BodyCard
                name={copy.outbox.images}
                tone="figure"
                count={image ? fieldCount(images.length, image.imagesMax) : undefined}
                countOver={image ? images.length > image.imagesMax : false}
              >
                  <FieldCard>
                    {images.length === 0 ? (
                      <div className="body-empty" data-edit={FIELD_ANCHOR.images}>
                        <ImageUploadButton appearance="tile" line={line} id={id} onUploaded={uploadImages} />
                        <p className="muted">{copy.outbox.noImages}</p>
                      </div>
                    ) : (
                      <div className="xhs-image-field">
                        <div className="xhs-thumbs" data-edit={FIELD_ANCHOR.images}>
                          {images.map((name, i) => (
                            <ImageThumb
                              key={`${name}-${i}`}
                              index={i}
                              src={noteImage(name)}
                              selection={imageSelection}
                              label={copy.outbox.viewImageN(i + 1)}
                              coverLabel={i === 0 ? copy.outbox.cover : copy.outbox.imageN(i + 1)}
                              imageLabel={copy.outbox.imageN(i + 1)}
                              onSelect={() => selectPreviewImage(i)}
                              actions={
                                <ImageActions
                                  className="xhs-thumb-actions"
                                  line={line}
                                  id={id}
                                  file={name}
                                  accept={IMAGE_ACCEPT}
                                  onUploaded={(file) => replaceImage(i, file)}
                                  onCopy={() => copyMediaImage(line, id, name)}
                                  copyDisabled={!exportReady}
                                  onRemove={() => removeImage(i)}
                                  removeLabel={copy.imageEdit.remove}
                                />
                              }
                            />
                          ))}
                          <ImageUploadButton appearance="tile" line={line} id={id} onUploaded={uploadImages} />
                        </div>
                        <ImageNoteField
                          className="xhs-image-note"
                          value={imageNotes[currentNote] ?? ''}
                          prefix={`${currentNote === 0 ? copy.outbox.cover : copy.outbox.imageN(currentNote + 1)} · `}
                          onChange={(text) => editImageNote(currentNote, text)}
                          onCommit={save}
                        />
                      </div>
                    )}
                  </FieldCard>
                </BodyCard>
                {titleField}
                {bodyField}
                {publishMetaFields}
                {hasPublishField(line, 'topics') ? (
                  <PublishInfoGroup id={`xhs-info-${id}`}>
                    <PublishInfoRow
                      label={copy.field.topics}
                      htmlFor={`xhs-topics-${id}`}
                      className="publish-info-row-topics"
                      controlClassName="publish-info-row-control-topics"
                    >
                      <ChipInput
                        id={`xhs-topics-${id}`}
                        value={topics}
                        ariaLabel={copy.field.topics}
                        placeholder={copy.outbox.topicPlaceholder}
                        max={image?.topicsMax}
                        fullLabel={image?.topicsMax != null ? copy.outbox.topicFull(image.topicsMax) : undefined}
                        itemMax={image?.topicMax}
                        itemTooLong={copy.outbox.topicTooLong}
                        removeLabel={copy.outbox.removeTopic}
                        dataEdit={FIELD_ANCHOR.topics}
                        onChange={(next) => {
                          editPlain({ topics: next }, editGroup(FIELD_ANCHOR.topics))
                          scheduleAutosave()
                        }}
                      />
                      {image?.topicsMax != null ? (
                        <span className={`publish-info-row-count muted${topics.length > image.topicsMax ? ' ship-count-over' : ''}`}>
                          {fieldCount(topics.length, image.topicsMax)}
                        </span>
                      ) : null}
                      <span className="publish-info-row-actions">
                        {fieldCopy(formatXhsTopics(topics), copy.outbox.copyTopics)}
                      </span>
                    </PublishInfoRow>
                  </PublishInfoGroup>
                ) : null}
              </div>
            ) : (
              <div className="body-edit">
                {line === 'jike' ? bodyField : titleField}
                {line === 'jike' ? titleField : bodyField}
                {publishMetaFields}
              </div>
            )}
            <div data-edit={FIELD_ANCHOR.ship}>
              <ShipPanel
                line={line}
                meta={{ ship, publishedAt: detail.publishedAt }}
                saving={saving}
                onSave={(patch, field) => {
                  if (!patch.ship) return
                  editPlain({ ship: applyShipPatch(shotRef.current.ship, patch.ship) }, editGroup(`${FIELD_ANCHOR.ship}.${field}`))
                  void saveQueue.saveNow()
                }}
              />
            </div>
            <DocTrail api={spec.api} id={detail.id} channel={line} artifacts={detail.artifacts ?? []} />
            </div>
          </DocHeader>
        </div>
      </DeskPanes>
    </>
  )
}

/** 知乎文档：正文与公众号同一套 Block[]，字段式块编辑由 useDocEditor + ArticleBodyFields 供能。 */
function BlockItemDoc({
  spec,
  line,
  id,
  detail,
  check,
  previewOpen,
  onTogglePreview,
  onSynced,
  onReload,
  renderList,
  frame,
}: {
  spec: OutboxView
  line: BlockLine
  id: string
  detail: ZhihuDetail
  check: Readiness | null
  previewOpen: boolean
  onTogglePreview: () => void
  onSynced: (next: Detail, nextCheck: Readiness) => void
  onReload?: () => Promise<Detail | null>
  renderList: (outline?: ReactNode) => ReactNode
  frame: ChannelFrame
}) {
  const copy = useCopy()
  const patchDoc = usePatchWithCheckMutation<ZhihuDetail, Readiness>(
    `${spec.api}/${encodeURIComponent(id)}`,
    `${spec.api}/${encodeURIComponent(id)}/readiness`,
    onSynced,
  )
  const doc = useDocEditor({
    doc: {
      id: detail.id,
      title: detail.title,
      digest: '',
      cover: null,
      meta: metaOf(detail),
      ship: detail.ship,
      blocks: detail.blocks,
      revision: detail.revision,
      readiness: detail.readiness,
      generated: detail.generated,
    },
    docKey: `${line}:${detail.id}`,
    locked: false,
    onPatch: async (patch, expectedRevision) => {
      const { detail: next } = await patchDoc.mutateAsync({ ...patch, expectedRevision, clientId: deskClientId })
      return { title: next.title, digest: '', cover: null, meta: metaOf(next), ship: next.ship, blocks: next.blocks, generated: next.generated, revision: next.revision }
    },
    onReload: onReload
      ? async () => {
          const next = await onReload()
          return next && 'blocks' in next
            ? { title: next.title, digest: '', cover: null, meta: metaOf(next), ship: next.ship, blocks: next.blocks, revision: next.revision }
            : null
        }
      : undefined,
  })

  const bodyCount = useMemo(() => [...blocksText(doc.draft)].length, [doc.draft])
  const bodyExcerpt = useMemo(() => {
    const text = blocksText(doc.draft).replace(/\s+/g, ' ').trim()
    const chars = [...text]
    return chars.length > 180 ? `${chars.slice(0, 180).join('')}…` : text
  }, [doc.draft])
  const previewRoles = previewRolesFor(line)
  const leadRole = previewRoles.includes(PREVIEW_ROLE.digest) ? PREVIEW_ROLE.digest : undefined
  const figureRole = previewRoles.includes(PREVIEW_ROLE.cover) && previewCoverFromFirstFigure(line, doc.meta.coverFile)
    ? PREVIEW_ROLE.cover
    : undefined
  const bodyHtml = useMemo(() => renderZhihuStudioBlocks(doc.draft, id, {
    copy: copy.codeChrome.copy,
    copyCode: copy.codeChrome.copyCode,
    expand: copy.codeChrome.expand,
    code: copy.layout.code,
  }, { leadRole, figureRole }), [doc.draft, id, copy.codeChrome, copy.layout.code, leadRole, figureRole])
  const outline = useMemo(() => outboxOutline(spec, doc.draft, copy), [spec, doc.draft, copy])
  const readiness = check ?? detail.readiness
  const exportReady = !doc.dirty && !doc.saving && readiness.exportReady
  const file = outboxFile(line, id)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sspaiFilesRef = useRef<string[]>([])
  const sspaiUploadedRef = useRef<Record<string, string>>({})
  const [sspaiCopy, setSspaiCopy] = useState<SspaiCopyState | null>(null)
  const [currentSection, setCurrentSection] = useState('')
  const aiRunning = useAiDraftSession(line, id)?.phase === 'running'
  const titlePulse = useValuePulse(doc.title, aiRunning)

  useDocOutlineSpy({ sections: outline, scrollRef, focus: doc.focus, onChange: setCurrentSection })

  const markdown = blockCopiesMarkdown(line)
  const copyMarkdownText = async (urls?: Record<string, string>) => {
    const figureUrl: MarkdownFigureUrl | undefined = urls ? (file) => urls[file] : undefined
    const text = composeWebPublishText({
      line,
      title: doc.title,
      body: renderMarkdownBlocks(doc.draft, figureUrl),
      meta: doc.meta,
      declaration: copy.platformField.declaration.find((option) => option.value === doc.meta.declaration)?.label,
    })
    await copyText(text)
    noteCopied(line, detail.id)
  }
  const closeSspaiCopy = () => {
    setSspaiCopy(null)
    sspaiFilesRef.current = []
    sspaiUploadedRef.current = {}
  }
  async function runSspaiTransfer() {
    const files = sspaiFilesRef.current
    const total = files.length
    const uploaded = sspaiUploadedRef.current
    const uploadedCount = () => files.reduce((count, file) => count + (uploaded[file] ? 1 : 0), 0)
    setSspaiCopy({ phase: 'transferring', total, done: uploadedCount() })
    try {
      for (const file of files) {
        if (uploaded[file]) continue
        uploaded[file] = await uploadSspaiFigure(detail.id, file)
        setSspaiCopy({ phase: 'transferring', total, done: uploadedCount() })
      }
      await copyMarkdownText(uploaded)
      setSspaiCopy({ phase: 'done', total, done: total })
    } catch (error) {
      setSspaiCopy({
        phase: 'error',
        total,
        done: uploadedCount(),
        error: error instanceof Error ? error.message : copy.outbox.sspaiTransfer.errorNote,
      })
    }
  }
  async function copySspaiPlaceholder() {
    try {
      await copyMarkdownText()
      closeSspaiCopy()
      notifyCopied()
    } catch (error) {
      setSspaiCopy((current) =>
        current
          ? { ...current, phase: 'error', error: error instanceof Error ? error.message : copy.outbox.sspaiTransfer.errorNote }
          : current,
      )
    }
  }
  const copyRich = async (): Promise<CopyResult> => {
    if (!exportReady) throw new Error(copy.check.blocked)
    if (line === 'sspai') {
      const files = sspaiFigureFiles(doc.draft)
      if (files.length === 0) {
        await copyMarkdownText()
        return
      }
      let connected = false
      try {
        connected = (await loadSspaiLogin()).connected
      } catch {
        connected = false
      }
      if (!connected) {
        await copyMarkdownText()
        return
      }
      sspaiFilesRef.current = files
      sspaiUploadedRef.current = {}
      setSspaiCopy({ phase: 'confirm', total: files.length, done: 0 })
      return 'handled'
    }
    if (markdown) {
      await copyMarkdownText()
    } else {
      const html = `<h2>${esc(doc.title)}</h2>\n${renderZhihuBlocks(doc.draft)}`
      await copyHtml(html, plainFromHtml(html))
      noteCopied(line, detail.id)
    }
  }

  async function applyStage(stage: Stage) {
    await doc.applyStage(stage, async (nextStage, expectedRevision) => {
      const next = await postJson<Detail>(`${spec.api}/${encodeURIComponent(id)}/stage`, {
        stage: nextStage,
        expectedRevision,
        clientId: deskClientId,
      })
      const nextCheck = await getJson<Readiness>(`${spec.api}/${encodeURIComponent(id)}/readiness`)
      onSynced(next, nextCheck)
      return next
    })
  }

  useDeskCommands({
    copy: copyRich,
    approve: () => void applyStage('review'),
    preview: onTogglePreview,
    versions: doc.revisions.toggle,
  })

  return (
    <>
      <DeskPanes
        {...deskPaneProps(
          frame,
          renderList(
            <DocOutline label={copy.toc} sections={outline} current={currentSection} onPick={doc.reveal} />,
          ),
        )}
        previewOpen={previewOpen}
        onTogglePreview={onTogglePreview}
        preview={
          <PreviewPane
            previewOpen={previewOpen}
            paneRef={doc.previewRef}
            onClick={(e) => {
              if (handlePreviewCodeClick(e.target, copy.codeChrome)) {
                e.preventDefault()
                e.stopPropagation()
                return
              }
              const hit = previewHitFromTarget(e.target)
              const anchor = hit?.getAttribute('data-preview') ?? ''
              if (anchor) doc.pickFromPreview(anchor, hit)
            }}
          >
            <BlockPlatformPreview line={line} id={id} title={doc.title} html={bodyHtml} excerpt={bodyExcerpt} blocks={doc.draft} meta={doc.meta} noTitle={copy.noTitle} publishedAt={detail.publishedAt} empty={<p className="muted">{copy.emptyParen}</p>} />
          </PreviewPane>
        }
      >
        <div className="pane-doc pane-doc-ship" ref={doc.editRef}>
          <DocHeader
            file={file}
            saving={doc.saving}
            savedAt={doc.savedAt}
            conflict={Boolean(doc.remote)}
            outline={{ sections: outline, current: currentSection, onPick: doc.reveal }}
            remote={doc.remote}
            local={{ title: doc.title, digest: '', blocks: doc.draft }}
            onLoadRemote={doc.acceptRemote}
            onKeepMine={doc.keepMine}
            note={doc.note}
            onRetry={() => void doc.saveNow()}
            onSaveNow={() => void doc.saveNow()}
            history={{
              canUndo: doc.canUndo,
              canRedo: doc.canRedo,
              onUndo: doc.applyUndo,
              onRedo: doc.applyRedo,
            }}
            revisions={doc.revisions}
            readiness={readiness}
            readinessLabel={copy.rail[line]}
            unsaved={doc.dirty}
            blocks={doc.draft}
            onJump={doc.reveal}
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
                idle={copy.copyFull}
                onCopy={copyRich}
              />
            }
            footer={<ManuscriptStatus segments={textStatus(copy, bodyCount)} />}
            piece={{ line, id: detail.id, title: doc.title, api: spec.api, listPath: spec.listTo }}
            previewOpen={previewOpen}
            onTogglePreview={onTogglePreview}
          >
            <div className="ship-scroll scroll-fade-y" ref={scrollRef}>
            <div className="body-edit">
              <BodyCard name={metaLabel(copy, titleLabel(line))} tone="head" updated={titlePulse}>
                <FieldCard>
                  <MarkedField
                    generated={doc.generated}
                    className="ship-input ship-title body-grow"
                    aria-label={metaLabel(copy, titleLabel(line))}
                    rows={1}
                    value={doc.title}
                    data-edit={HEAD_TITLE}
                    onFocus={() => doc.seek(HEAD_TITLE)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.key === 'Process') return
                      if (e.key === 'Enter') e.preventDefault()
                    }}
                    onChange={(e) => doc.applyDoc({ title: e.target.value.replaceAll('\n', ''), focus: HEAD_TITLE })}
                    onBlur={(e) => {
                      if (isOverlayBlur(e)) return
                      const next = doc.titleRef.current.trim()
                      if (!next) {
                        doc.updateTitle(doc.savedRef.current.title)
                        return
                      }
                      if (next !== doc.titleRef.current) doc.applyDoc({ title: next, focus: HEAD_TITLE })
                      if (next === doc.savedRef.current.title) return
                      void doc.saveNow()
                    }}
                  />
                </FieldCard>
              </BodyCard>
              <PublishCoverField
                line={line}
                id={id}
                meta={doc.meta}
                onChange={(next, anchor) => doc.applyMeta(next, anchor)}
                onSave={() => void doc.saveNow()}
              />
              <ArticleBodyFields
                line={line}
                articleId={id}
                blocks={doc.draft}
                locked={false}
                onChange={doc.applyDraft}
                onSeek={doc.seek}
                onZoom={() => {}}
                onCommit={(anchor) => void doc.saveBody(anchor)}
                savedAnchor={doc.flash.anchor}
                generated={doc.generated}
                onGenerated={doc.noteGenerated}
              />
              <PublishMetaFields
                line={line}
                id={id}
                meta={doc.meta}
                onChange={(next, anchor) => doc.applyMeta(next, anchor)}
                onSave={() => void doc.saveNow()}
              />
              <div data-edit={FIELD_ANCHOR.ship}>
                <ShipPanel
                  line={line}
                  meta={{ ship: doc.ship, publishedAt: detail.publishedAt }}
                  saving={doc.saving}
                  onSave={(patch) => {
                    if (!patch.ship) return
                    doc.applyDoc({ ship: applyShipPatch(doc.ship, patch.ship), focus: FIELD_ANCHOR.ship })
                    void doc.saveNow()
                  }}
                />
              </div>
              <DocTrail api={spec.api} id={detail.id} channel={line} artifacts={detail.artifacts ?? []} />
              </div>
            </div>
          </DocHeader>
        </div>
      </DeskPanes>
      <SspaiCopyDialog
        state={sspaiCopy}
        onConfirm={() => void runSspaiTransfer()}
        onRetry={() => void runSspaiTransfer()}
        onCopyPlaceholder={() => void copySspaiPlaceholder()}
        onClose={closeSspaiCopy}
      />
    </>
  )
}

function Items({ line }: { line: OutboxLine }) {
  const copy = useCopy()
  const spec = outboxView(line, copy)
  const { id } = useParams()
  const stageFilter = parseListStage(useLocation().search)
  const queryClient = useQueryClient()
  const list = useQuery(outboxListQuery<Row>(spec.api))
  const opened = useQuery({ ...outboxDocQuery<Detail>(spec.api, id ?? ''), enabled: Boolean(id) })
  const openedCheck = useQuery({ ...outboxCheckQuery<Readiness>(spec.api, id ?? ''), enabled: Boolean(id) })
  const preview = useDeskPreview(line)
  const rows = list.data?.items ?? null
  const readErrors = list.data?.readErrors ?? []
  const detail = opened.data?.id === id ? opened.data : null
  const check = detail ? (openedCheck.data ?? null) : null
  const listError = list.isError
  const docError = Boolean(id) && (opened.isError || opened.failureCount > 0 || openedCheck.isError || openedCheck.failureCount > 0)
  const emptyVisible = rows !== null && rows.every((row) => !matchesListStage(row.stage, stageFilter))

  function reload() {
    void list.refetch()
    if (id) {
      void opened.refetch()
      void openedCheck.refetch()
    }
  }

  function onSynced(next: Detail, nextCheck: Readiness) {
    queryClient.setQueryData(outboxDocQuery<Detail>(spec.api, next.id).queryKey, next)
    queryClient.setQueryData(outboxCheckQuery<Readiness>(spec.api, next.id).queryKey, nextCheck)
    queryClient.setQueryData(outboxListQuery<Row>(spec.api).queryKey, (current) => {
      if (!current) return current
      return {
        ...current,
        items: current.items.map((row) =>
          row.id === next.id
            ? {
                ...row,
                title: next.title,
                stage: next.stage,
                publishedAt: next.publishedAt,
                ship: next.ship,
                revision: next.revision,
                updatedAt: next.updatedAt,
              }
            : row,
        ),
      }
    })
  }

  const hrefFor = (row: Row) => listStageHref(`${spec.listTo}/${row.id}`, stageFilter)
  const created = useCreateManuscript(spec.api, (itemId) => listStageHref(`${spec.listTo}/${itemId}`, ''), platformContent(line)?.shape === 'post' ? 'body' : 'title')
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
      filterPath={spec.listTo}
      label={spec.listLabel}
      href={hrefFor}
      error={listError}
      readErrors={readErrors}
      onRetry={reload}
      onPrefetch={(itemId) =>
        queryClient.ensureQueryData({ ...outboxDocQuery<Detail>(spec.api, itemId), revalidateIfStale: false }).catch(() => undefined)
      }
      outline={outline}
    />
  )

  async function reloadDoc(): Promise<Detail | null> {
    const next = await opened.refetch()
    return next.data && next.data.id === id ? next.data : null
  }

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
    <DeskMiddlePane previewOpen={preview.open} onTogglePreview={preview.toggle}>
      {body}
    </DeskMiddlePane>
  )

  if (!rows) {
    return panes(noDocPane(listError ? <PageError onRetry={reload} /> : <PageLoading />), true)
  }
  if (docError) return panes(noDocPane(<PageError onRetry={reload} />), true)
  if (!detail) {
    return panes(noDocPane(id || !emptyVisible ? <PageLoading /> : null), Boolean(id) || !emptyVisible)
  }

  return isBlockLine(line) && 'blocks' in detail ? (
    <BlockItemDoc
      key={detail.id}
      spec={spec}
      line={line}
      id={detail.id}
      detail={detail}
      check={check}
      previewOpen={preview.open}
      onTogglePreview={preview.toggle}
      onSynced={onSynced}
      onReload={reloadDoc}
      renderList={renderList}
      frame={frame}
    />
  ) : !isBlockLine(line) && 'body' in detail ? (
    <ItemDoc
      key={detail.id}
      spec={spec}
      line={line}
      id={detail.id}
      detail={detail}
      check={check}
      previewOpen={preview.open}
      onTogglePreview={preview.toggle}
      onSynced={onSynced}
      renderList={renderList}
      frame={frame}
    />
  ) : null
}

export function OutboxDesk({ line }: { line: OutboxLine }) {
  const spec = outboxView(line, useCopy())
  const { search } = useLocation()
  const to = (path: string) => `${path}${search}`

  return (
    <div className="desk-col">
      <Routes>
        <Route path={`${spec.routePath}/:id`} element={<Items line={line} />} />
        <Route path={spec.routePath} element={<Items line={line} />} />
        <Route path="*" element={<Navigate to={to(spec.listTo)} replace />} />
      </Routes>
    </div>
  )
}
