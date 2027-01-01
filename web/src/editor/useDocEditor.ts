import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { blocksText, type Block } from '../../../src/core/blocks.ts'
import { labeledText } from '../../../src/core/revisions.ts'
import {
  editGroup,
  sameDocContent,
  structureGroup,
  type DocSnapshot,
} from '../../../src/core/editHistory.ts'
import { HEAD_COVER, HEAD_DIGEST, HEAD_TITLE } from '../../../src/core/preview.ts'
import { copyOf } from '../lib/copy/index.ts'
import { describeSaved } from '../lib/labels.ts'
import { getLocale } from '../lib/locale.tsx'
import { useDeskDirty } from '../components/LeaveDirty.tsx'
import { type Readiness, type ShipMetaPatch } from '../lib/http.ts'
import type { Stage } from '../../../src/core/status.ts'
import { consumePointerDrag, flashEdge, resetShift, shiftItems } from '../lib/settleShift.ts'
import { alignEditToPreview, focusEdit, holdPreviewPosition, holdShipScroll, inputKeepsShipScroll, keepOf, paintPreviewSelection, placeEdit, restoreShipScroll, seekPreview, type BodyApi } from './previewSync.ts'
import { usePreviewFollow } from './usePreviewFollow.ts'
import { useEditStack } from './useEditStack.ts'
import { useRevisionBook } from './useRevisionBook.ts'
import { useManuscriptSave, type SaveRequest } from './useManuscriptSave.ts'
import { advanceBlockBaseline, advanceFieldBaseline, mergeBlocks, mergeFields } from './manuscriptMerge.ts'
import { changedMeta, metaOf, sameMeta, type PublishMetaShot } from '../lib/publishMeta.ts'
import { publishMetaRevisionRows } from '../components/PublishMetaFields.tsx'
import { shipRevisionRows } from '../components/ShipPanel.tsx'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import type { ArticleCover } from '../../../src/core/article.ts'
import { changedShip, sameShip, type Ship } from '../../../src/core/ship.ts'

function coverOf(value: ArticleCover | null | undefined): ArticleCover {
  return value && value.art ? { art: value.art } : null
}

function sameCover(a: ArticleCover, b: ArticleCover): boolean {
  return a?.art === b?.art
}

type EditorSnapshot = DocSnapshot & { sourceUrl: string; cover: ArticleCover; meta: PublishMetaShot; ship: Ship }

/** 各产线共有的稿面：知乎详情给 digest 传空串，其余字段两线同形。 */
export type DocDetail = {
  id: string
  title: string
  digest: string
  sourceUrl?: string
  cover?: ArticleCover | null
  meta?: Partial<PublishMetaShot>
  ship?: Ship
  blocks: Block[]
  revision: string
  updatedAt?: string
  readiness?: Readiness
  generated?: string[]
}

export type DocPatch = ShipMetaPatch & Partial<PublishMetaShot> & {
  title?: string
  digest?: string
  sourceUrl?: string
  blocks?: Block[]
  blockEdit?: { index: number; block: Block }
  /** 公众号封面：与正文、发布记录同进快照，换图、删图和撤销重做共用一条保存队列。 */
  cover?: ArticleCover
  generatedText?: string
}

/** 服务端保存成功后的稿面快照；公众号 ArticleDoc 与知乎详情都满足。 */
export type SavedDoc = { title: string; digest: string; sourceUrl?: string; cover?: ArticleCover | null; meta?: PublishMetaShot; ship?: Ship; blocks: Block[]; generated?: string[]; revision: string; updatedAt?: string }

/**
 * 结构化文稿编辑的核心：草稿、撤销组、diff 保存（单块走 blockEdit 定向写）、自动保存、⌘S、
 * 聚焦与预览联动、脏态与窗口聚焦静默重取。产线差异（封面、配图、复制载荷、阶段流转）由各线包装层补充。
 */
export function useDocEditor({
  doc,
  docKey,
  locked,
  onPatch,
  onReload,
}: {
  doc: DocDetail
  docKey: string
  locked: boolean
  onPatch: (patch: DocPatch, expectedRevision: string) => Promise<SavedDoc>
  onReload?: () => Promise<SavedDoc | null>
}) {
  const [title, setTitle] = useState(doc.title)
  const [digest, setDigest] = useState(doc.digest)
  const [sourceUrl, setSourceUrl] = useState(doc.sourceUrl ?? '')
  const [cover, setCover] = useState<ArticleCover>(() => coverOf(doc.cover))
  const [draft, setDraft] = useState(doc.blocks)
  const [meta, setMeta] = useState<PublishMetaShot>(() => metaOf(doc.meta))
  const [ship, setShip] = useState<Ship>(() => doc.ship ?? {})
  const [generated, setGenerated] = useState(doc.generated ?? [])
  const generatedTextRef = useRef('')
  const [loadedKey, setLoadedKey] = useState(docKey)
  const [serverShot, setServerShot] = useState(() => ({ title: doc.title, digest: doc.digest, sourceUrl: doc.sourceUrl ?? '', cover: coverOf(doc.cover), blocks: doc.blocks, meta: metaOf(doc.meta), ship: doc.ship ?? {} }))
  const historyResetRef = useRef<() => void>(() => {})

  useEffect(() => {
    // 只在换稿（或公众号换阶段）时整篇换入。保存回写若也走这里，会把刚撤销的本地稿盖掉。
    save.clearScheduled()
    scrollHoldRef.current = null
    updateTitle(doc.title)
    updateDigest(doc.digest)
    updateSourceUrl(doc.sourceUrl ?? '')
    updateCover(coverOf(doc.cover))
    updateDraft(doc.blocks)
    const nextMeta = metaOf(doc.meta)
    metaRef.current = nextMeta
    setMeta(nextMeta)
    const nextShip = doc.ship ?? {}
    shipRef.current = nextShip
    setShip(nextShip)
    savedRef.current = { title: doc.title, digest: doc.digest, sourceUrl: doc.sourceUrl ?? '', cover: coverOf(doc.cover), blocks: doc.blocks, meta: nextMeta, ship: nextShip }
    serverBaseRef.current = savedRef.current
    localStructureChangedRef.current = false
    setRemote(null)
    save.setRevision(doc.revision)
    historyResetRef.current()
    setServerShot(savedRef.current)
    setLoadedKey(docKey)
    save.markSaved(doc.updatedAt ? Date.parse(doc.updatedAt) || null : null)
    // 换稿时读取当时的文稿；保存回写不在依赖里。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey])
  const [flash, setFlash] = useState({ anchor: '', token: 0 })
  const [focus, setFocus] = useState('')
  const previewRef = useRef<HTMLDivElement>(null)
  const editRef = useRef<HTMLDivElement>(null)
  const bodyApiRef = useRef<BodyApi | null>(null)
  const titleRef = useRef(title)
  const digestRef = useRef(digest)
  const sourceUrlRef = useRef(sourceUrl)
  const coverRef = useRef(cover)
  const draftRef = useRef(draft)
  const metaRef = useRef(meta)
  const shipRef = useRef(ship)
  const savedRef = useRef({ title: doc.title, digest: doc.digest, sourceUrl: doc.sourceUrl ?? '', cover: coverOf(doc.cover), blocks: doc.blocks, meta: metaOf(doc.meta), ship: doc.ship ?? {} })
  const serverBaseRef = useRef(savedRef.current)
  const localStructureChangedRef = useRef(false)
  const lastAnchorRef = useRef('')
  const [remote, setRemote] = useState<SavedDoc | null>(null)
  const restoreHistoryRef = useRef<(value: EditorSnapshot) => void>(() => {})
  const focusRef = useRef('')
  const restoreFocusRef = useRef('')
  const scrollHoldRef = useRef<ReturnType<typeof holdShipScroll> | false | null>(null)
  const structureShiftRef = useRef(false)
  const shiftCheckRef = useRef(false)
  const shiftDocRef = useRef(docKey)
  const scheduleAutosaveRef = useRef<() => void>(() => {})

  const updateTitle = useCallback((next: string) => {
    titleRef.current = next
    setTitle(next)
  }, [])

  const updateDigest = useCallback((next: string) => {
    digestRef.current = next
    setDigest(next)
  }, [])

  const updateSourceUrl = useCallback((next: string) => {
    sourceUrlRef.current = next
    setSourceUrl(next)
  }, [])

  const updateCover = useCallback((next: ArticleCover) => {
    coverRef.current = next
    setCover(next)
  }, [])

  const updateDraft = useCallback((next: typeof draft) => {
    draftRef.current = next
    setDraft(next)
  }, [])

  const updateShip = useCallback((next: Ship) => {
    shipRef.current = next
    setShip(next)
  }, [])

  const docSnapshot = useCallback((): EditorSnapshot => {
    return {
      title: titleRef.current,
      digest: digestRef.current,
      sourceUrl: sourceUrlRef.current,
      blocks: draftRef.current,
      cover: coverRef.current,
      meta: metaRef.current,
      ship: shipRef.current,
      focus: focusRef.current,
    }
  }, [])

  const history = useEditStack<EditorSnapshot>({
    current: docSnapshot,
    same: (a, b) => sameDocContent(a, b) && a.sourceUrl === b.sourceUrl && sameCover(a.cover, b.cover) && sameMeta(a.meta, b.meta) && sameShip(a.ship, b.ship),
    apply: (value) => restoreHistoryRef.current(value),
    disabled: locked,
  })
  const { reset: resetHistory, record: recordHistory } = history
  historyResetRef.current = resetHistory
  const { canUndo, canRedo } = history

  const applyDoc = useCallback(
    (patch: { title?: string; digest?: string; sourceUrl?: string; cover?: ArticleCover; blocks?: Block[]; meta?: PublishMetaShot; ship?: Ship; focus?: string }, reason: 'edit' | 'structure' = 'edit') => {
      const before = docSnapshot()
      const after: EditorSnapshot = {
        title: patch.title ?? before.title,
        digest: patch.digest ?? before.digest,
        sourceUrl: patch.sourceUrl ?? before.sourceUrl,
        cover: patch.cover === undefined ? before.cover : patch.cover,
        blocks: patch.blocks ?? before.blocks,
        meta: patch.meta ?? before.meta,
        ship: patch.ship ?? before.ship,
        focus: patch.focus ?? before.focus,
      }
      const group = reason === 'structure' ? structureGroup() : editGroup(after.focus)
      // 打字的锚点在 beforeinput 里已经记下。这里再记会落在输入框变高之后。
      if ((patch.blocks || patch.title != null || patch.digest != null) && (reason === 'structure' || scrollHoldRef.current == null)) {
        scrollHoldRef.current = holdShipScroll(editRef.current)
      }
      if (reason === 'structure') {
        // 普通改字不维护位置基线；结构提交前的 DOM 仍是旧排列，先刷新一次再比较新位置。
        shiftItems(editRef.current, '.body-card[data-keep], .body-card-slot[data-keep]', (el) => el.dataset.keep ?? '', false, 'cards')
        structureShiftRef.current = true
        localStructureChangedRef.current = true
      }
      recordHistory(before, after, group)
      if (patch.title != null) updateTitle(after.title)
      if (patch.digest != null) updateDigest(after.digest)
      if (patch.sourceUrl != null) updateSourceUrl(after.sourceUrl)
      if (patch.cover !== undefined) updateCover(after.cover)
      if (patch.blocks) updateDraft(after.blocks)
      if (patch.meta) { metaRef.current = after.meta; setMeta(after.meta) }
      if (patch.ship) updateShip(after.ship)
      if (reason === 'structure' && after.focus) restoreFocusRef.current = after.focus
      if (reason === 'edit') scheduleAutosaveRef.current()
    },
    [docSnapshot, recordHistory, updateCover, updateDigest, updateShip, updateSourceUrl, updateDraft, updateTitle],
  )

  const applyDraft = useCallback(
    (next: typeof draft, reason: 'edit' | 'structure' = 'edit', nextFocus?: string) => {
      applyDoc({ blocks: next, focus: nextFocus }, reason)
    },
    [applyDoc],
  )

  const save = useManuscriptSave<DocPatch, SavedDoc>({
    revision: doc.revision,
    updatedAt: doc.updatedAt,
    locked,
    send: onPatch,
    buildCurrent: buildDocPatch,
    reload: onReload,
    onRemote: mergeRemote,
  })
  const { saving, savedAt, note, showNote, retry, saveNow, saveAndStage } = save

  scheduleAutosaveRef.current = save.scheduleAutosave

  const incomingShot = { title: doc.title, digest: doc.digest, sourceUrl: doc.sourceUrl ?? '', cover: coverOf(doc.cover), blocks: doc.blocks, meta: metaOf(doc.meta), ship: doc.ship ?? {} }
  const shotReady = loadedKey === docKey
  const revisionsBook = useRevisionBook({
    docKey,
    server: shotReady ? serverShot : incomingShot,
    current: shotReady ? { title, digest, sourceUrl, cover, blocks: draft, meta, ship } : incomingShot,
    disabled: locked,
    toText: (shot) => {
      const copy = copyOf(getLocale())
      const field = copy.field
      return labeledText([
        { label: field.title, text: shot.title },
        { label: field.digest, text: shot.digest },
        { label: copy.platformField.label.sourceUrl, text: shot.sourceUrl ?? '' },
        { label: copy.platformField.label.cover, text: shot.cover?.art ?? '' },
        { label: field.body, text: blocksText(shot.blocks) },
        ...(shot.meta ? publishMetaRevisionRows(shot.meta, copy) : []),
        ...shipRevisionRows(shot.ship, copy),
      ])
    },
    onRestore: (shot) => {
      localStructureChangedRef.current = JSON.stringify(shot.blocks) !== JSON.stringify(savedRef.current.blocks)
      applyDoc({ title: shot.title, digest: shot.digest, sourceUrl: shot.sourceUrl, cover: shot.cover, blocks: shot.blocks, meta: shot.meta, ship: shot.ship }, 'edit')
    },
  })

  function restoreSnapshot(value: EditorSnapshot) {
    shiftCheckRef.current = true
    localStructureChangedRef.current = JSON.stringify(value.blocks) !== JSON.stringify(savedRef.current.blocks)
    scrollHoldRef.current = holdShipScroll(editRef.current)
    restoreFocusRef.current = value.focus
    focusRef.current = value.focus
    // 撤销/重做恢复的焦点才是当前锚点，不能让旧结构提交留下来的锚点继续驱动后续保存定位。
    if (!value.focus.startsWith('head.')) lastAnchorRef.current = value.focus
    updateTitle(value.title)
    updateDigest(value.digest)
    updateSourceUrl(value.sourceUrl)
    updateCover(value.cover)
    updateDraft(value.blocks)
    metaRef.current = value.meta
    setMeta(value.meta)
    updateShip(value.ship)
    if (!value.focus) setFocus('')
    void save.saveNow()
  }
  restoreHistoryRef.current = restoreSnapshot

  const seek = useCallback((anchor: string) => {
    focusRef.current = anchor
    setFocus(anchor)
    if (anchor && !anchor.startsWith('head.')) lastAnchorRef.current = anchor
    const root = previewRef.current
    if (!root || !anchor) return
    seekPreview(root, anchor, editRef.current, true)
  }, [])

  const reveal = useCallback(
    (anchor: string) => {
      // 正文窗口化后，先让卡片进渲染范围；锚点不在正文里才走整页查找。
      if (bodyApiRef.current?.reveal(anchor, 'start')) return
      const doc = editRef.current
      if (doc) focusEdit(doc, anchor)
      seek(anchor)
    },
    [seek],
  )

  const pickFromPreview = useCallback((anchor: string, hit?: HTMLElement | null) => {
    focusRef.current = anchor
    setFocus(anchor)
    if (anchor && !anchor.startsWith('head.')) lastAnchorRef.current = anchor
    const edit = editRef.current
    if (!edit) return
    // 卡片还没挂上时，正文自己滚进范围再对齐，右栏保持不动。
    if (bodyApiRef.current?.reveal(anchor, 'align', hit)) return
    const release = holdPreviewPosition()
    alignEditToPreview(edit, anchor, hit)
    release()
  }, [])

  const rememberFocus = useCallback((anchor: string) => {
    setFocus(anchor)
    if (anchor && !anchor.startsWith('head.')) lastAnchorRef.current = anchor
  }, [])

  usePreviewFollow(editRef, previewRef, focusRef, rememberFocus)

  useEffect(() => {
    const root = editRef.current
    if (!root) return
    let frame = 0
    const onBeforeInput = (event: InputEvent) => {
      scrollHoldRef.current = inputKeepsShipScroll(root, event.target, event.inputType)
        ? false
        : holdShipScroll(root)
      cancelAnimationFrame(frame)
      // 这次输入若没有改稿，下一帧丢掉锚点，避免以后的操作沿用旧位置。
      frame = requestAnimationFrame(() => {
        scrollHoldRef.current = null
      })
    }
    root.addEventListener('beforeinput', onBeforeInput)
    return () => {
      root.removeEventListener('beforeinput', onBeforeInput)
      cancelAnimationFrame(frame)
    }
  }, [])

  // 先把上沿那一块放回原处，再放置焦点。目录和检查跳转仍走 reveal。
  // 冲突提示出现或消失时也走这里。载入对方的稿会换掉正文，不补滚动读数。
  useLayoutEffect(() => {
    const hold = scrollHoldRef.current || null
    scrollHoldRef.current = null
    const structure = structureShiftRef.current
    structureShiftRef.current = false
    const checkShift = shiftCheckRef.current || structure || shiftDocRef.current !== docKey
    shiftCheckRef.current = false
    const dragged = consumePointerDrag()
    restoreShipScroll(hold)
    // 换稿时卡片换成另一批：上一份稿件的读数作废，否则会按占位位置给新稿补间。
    if (shiftDocRef.current !== docKey) {
      shiftDocRef.current = docKey
      resetShift('cards')
    }
    const root = editRef.current
    const anchor = restoreFocusRef.current
    restoreFocusRef.current = ''
    if (root && anchor) {
      // 窗口化后卡片可能已滚出渲染范围；先把它带回来，再放焦点。
      if (!bodyApiRef.current?.reveal(anchor, 'nearest')) placeEdit(root, anchor)
    }
    // 普通改字不搬动卡片，不必每次读取所有卡片的 offsetTop；结构、撤销和远端替换仍检查位移。
    const moved = checkShift
      ? shiftItems(root, '.body-card[data-keep], .body-card-slot[data-keep]', (el) => el.dataset.keep ?? '', structure && !dragged, 'cards')
      : new Set<string>()
    if (structure && !dragged && root && anchor) {
      const field = root.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
      const card = field instanceof Element ? field.closest('.body-card') : null
      if (card instanceof HTMLElement && moved.has(keepOf(card))) flashEdge(card)
    }
    if (!anchor) return
    seek(anchor)
  }, [draft, title, digest, remote, seek, docKey])

  useLayoutEffect(() => {
    const preview = previewRef.current
    if (!preview) return
    // 预览 HTML 在同一次提交里换掉，选区范围要按新节点重画。
    paintPreviewSelection(preview, editRef.current, focus)
  }, [focus, draft, title, digest])

  const dirty =
    JSON.stringify(draft) !== JSON.stringify(doc.blocks) ||
    title.trim() !== doc.title ||
    digest !== doc.digest ||
    sourceUrl !== (doc.sourceUrl ?? '') ||
    !sameCover(cover, coverOf(doc.cover)) ||
    !sameMeta(meta, metaOf(doc.meta)) ||
    !sameShip(ship, doc.ship ?? {})
  useDeskDirty(dirty)

  useEffect(() => {
    if (!flash.anchor) return
    const timer = window.setTimeout(() => setFlash({ anchor: '', token: 0 }), 1600)
    return () => window.clearTimeout(timer)
  }, [flash])

  const saveBody = useCallback((anchor?: string) => {
    if (anchor) lastAnchorRef.current = anchor
    void saveNow()
  }, [saveNow])

  // 冲突提示插在滚动区里。出现或消失前记下上沿那一块；已有锚点时不覆盖。
  function pinShipScroll() {
    if (scrollHoldRef.current) return
    scrollHoldRef.current = holdShipScroll(editRef.current)
  }

  function adopt(next: SavedDoc) {
    shiftCheckRef.current = true
    save.acceptRemote(next.revision)
    scrollHoldRef.current = null
    updateTitle(next.title)
    updateDigest(next.digest)
    updateSourceUrl(next.sourceUrl ?? '')
    const nextCover = next.cover === undefined ? coverRef.current : coverOf(next.cover)
    updateCover(nextCover)
    updateDraft(next.blocks)
    const nextMeta = next.meta ? metaOf(next.meta) : metaRef.current
    metaRef.current = nextMeta
    setMeta(nextMeta)
    const nextShip = next.ship ?? shipRef.current
    updateShip(nextShip)
    savedRef.current = { title: next.title, digest: next.digest, sourceUrl: next.sourceUrl ?? '', cover: nextCover, blocks: next.blocks, meta: nextMeta, ship: nextShip }
    serverBaseRef.current = savedRef.current
    localStructureChangedRef.current = false
    setServerShot(savedRef.current)
    resetHistory()
    setRemote(null)
  }

  function mergeRemote(next: SavedDoc, allowAutoMerge: boolean) {
    shiftCheckRef.current = true
    const remote: EditorSnapshot = {
      title: next.title,
      digest: next.digest,
      sourceUrl: next.sourceUrl ?? '',
      cover: next.cover === undefined ? coverRef.current : coverOf(next.cover),
      blocks: next.blocks,
      meta: next.meta ? metaOf(next.meta) : metaRef.current,
      ship: next.ship ?? serverBaseRef.current.ship,
      focus: focusRef.current,
    }
    const local = docSnapshot()
    const scalar = mergeFields(serverBaseRef.current, local, remote, ['title', 'digest', 'sourceUrl', 'cover', 'meta', 'ship'])
    const body = mergeBlocks(serverBaseRef.current.blocks, local.blocks, remote.blocks, {
      localStructureChanged: localStructureChangedRef.current,
    })
    const conflicts = [...scalar.conflicts, ...body.conflicts]
    if (conflicts.length > 0 || !allowAutoMerge) {
      pinShipScroll()
      setRemote({ ...next, revision: next.revision })
      return 'conflict' as const
    }

    const merged: EditorSnapshot = { ...scalar.value, ...body.value, focus: local.focus }
    const acceptedScalars = advanceFieldBaseline(savedRef.current, serverBaseRef.current, local, remote, ['title', 'digest', 'sourceUrl', 'cover', 'meta', 'ship'])
    savedRef.current = {
      ...acceptedScalars,
      blocks: advanceBlockBaseline(savedRef.current.blocks, serverBaseRef.current.blocks, local.blocks, remote.blocks),
    }
    serverBaseRef.current = { ...remote }
    setRemote(null)

    if (merged.title !== local.title) updateTitle(merged.title)
    if (merged.digest !== local.digest) updateDigest(merged.digest)
    if (merged.sourceUrl !== local.sourceUrl) updateSourceUrl(merged.sourceUrl)
    if (!sameCover(merged.cover, local.cover)) updateCover(merged.cover)
    if (!sameMeta(merged.meta, local.meta)) { metaRef.current = merged.meta; setMeta(merged.meta) }
    if (!sameShip(merged.ship, local.ship)) updateShip(merged.ship)
    if (JSON.stringify(merged.blocks) !== JSON.stringify(local.blocks)) updateDraft(merged.blocks)
    if (!sameDocContent(merged, local) || !sameCover(merged.cover, local.cover) || !sameMeta(merged.meta, local.meta) || !sameShip(merged.ship, local.ship)) {
      recordHistory(local, merged, 'external-merge')
    }
    return 'merged' as const
  }

  useEffect(() => {
    setGenerated(doc.generated ?? [])
    void save.receiveRemote({
      title: doc.title,
      digest: doc.digest,
      sourceUrl: doc.sourceUrl,
      cover: doc.cover,
      blocks: doc.blocks,
      meta: doc.meta ? metaOf(doc.meta) : undefined,
      ship: doc.ship,
      revision: doc.revision,
      updatedAt: doc.updatedAt,
    })
    // 只在服务端 revision 变化时合并，本地输入不应反复触发远端判断。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.revision])

  function buildDocPatch(): SaveRequest<DocPatch, SavedDoc> | null {
    const saved = savedRef.current
    const nextTitle = titleRef.current.trim()
    if (!nextTitle) {
      if (titleRef.current !== saved.title) updateTitle(saved.title)
    } else if (nextTitle !== titleRef.current) {
      updateTitle(nextTitle)
    }
    const patch: DocPatch = {}
    const fullWrite = save.fullWriteAfterConflictRef.current
    let label = ''
    let anchor = ''
    const fieldLabel = copyOf(getLocale()).field
    if (nextTitle && (fullWrite || nextTitle !== saved.title)) {
      patch.title = nextTitle
      label = fieldLabel.title
      anchor = HEAD_TITLE
    }
    if (fullWrite || digestRef.current !== saved.digest) {
      patch.digest = digestRef.current
      label = fieldLabel.digest
      anchor = HEAD_DIGEST
    }
    if (fullWrite || sourceUrlRef.current !== saved.sourceUrl) {
      patch.sourceUrl = sourceUrlRef.current
      label = copyOf(getLocale()).platformField.label.sourceUrl
    }
    const coverChanged = !sameCover(saved.cover, coverRef.current)
    const coverWritten = coverChanged || (fullWrite && (saved.cover != null || coverRef.current != null || serverBaseRef.current.cover != null))
    if (coverWritten) {
      patch.cover = coverRef.current
      label = copyOf(getLocale()).platformField.label.cover
      anchor = HEAD_COVER
    }
    const metaPatch = changedMeta(saved.meta, metaRef.current)
    const metaChanged = Object.keys(metaPatch).length > 0
    if (metaChanged) Object.assign(patch, metaPatch)
    const shipPatch = changedShip(saved.ship, shipRef.current)
    const shipChanged = shipPatch != null
    if (shipChanged) {
      patch.ship = shipPatch
      if (!label) label = copyOf(getLocale()).ship.record
    }
    if (fullWrite || JSON.stringify(draftRef.current) !== JSON.stringify(saved.blocks)) {
      anchor = lastAnchorRef.current
      label = describeSaved(draftRef.current, anchor)
      const curr = draftRef.current
      const prev = saved.blocks
      // 常规编辑只改一个块时定向提交；冲突后块索引可能来自另一版结构，首次必须完整提交。
      if (!save.fullWriteAfterConflictRef.current && curr.length === prev.length) {
        let diffIndex = -1
        let diffCount = 0
        for (let i = 0; i < curr.length; i++) {
          if (JSON.stringify(curr[i]) !== JSON.stringify(prev[i])) {
            diffCount++
            diffIndex = i
            if (diffCount > 1) break
          }
        }
        if (diffCount === 1 && diffIndex >= 0) {
          patch.blockEdit = { index: diffIndex, block: curr[diffIndex] }
        } else {
          patch.blocks = curr
        }
      } else {
        patch.blocks = curr
      }
    }
    const accepted = generatedTextRef.current
    if (patch.title == null && patch.digest == null && patch.sourceUrl == null && patch.blocks == null && patch.blockEdit == null && !metaChanged && !coverWritten && !shipChanged) {
      generatedTextRef.current = ''
      return null
    }
    if (accepted) patch.generatedText = accepted
    const sentDigest = digestRef.current
    const sentCover = coverRef.current
    const sentShip = shipRef.current
    const sentBlocks = patch.blocks
    const sentBlockEdit = patch.blockEdit
    const sentDraftSnapshot = JSON.stringify(draftRef.current)
    const sentMeta = metaRef.current
    return {
      patch,
      label,
      onSaved(next, quiet) {
        const stillCurrent = JSON.stringify(draftRef.current) === sentDraftSnapshot
        if (generatedTextRef.current === accepted) generatedTextRef.current = ''
        if (next.generated) setGenerated(next.generated)
        const nextMeta = next.meta ? metaOf(next.meta) : metaRef.current
        if (sameMeta(metaRef.current, sentMeta)) { metaRef.current = nextMeta; setMeta(nextMeta) }
        const nextCover = next.cover === undefined ? sentCover : coverOf(next.cover)
        if (sameCover(coverRef.current, sentCover)) updateCover(nextCover)
        const nextShip = next.ship ?? sentShip
        if (sameShip(shipRef.current, sentShip)) updateShip(nextShip)
        savedRef.current = { title: next.title, digest: next.digest, sourceUrl: next.sourceUrl ?? '', cover: nextCover, blocks: next.blocks, meta: nextMeta, ship: nextShip }
        serverBaseRef.current = savedRef.current
        setServerShot(savedRef.current)
        revisionsBook.markSaved(savedRef.current)
        if (patch.title != null && titleRef.current.trim() === patch.title) updateTitle(next.title)
        // 摘要留空时由服务端按首段推导；正文改完也要接收新的推导结果，否则会被当成外部更新。
        if (digestRef.current === sentDigest) updateDigest(next.digest)
        if ((sentBlocks || sentBlockEdit) && stillCurrent) {
          localStructureChangedRef.current = false
          updateDraft(next.blocks)
        }
        history.close()
        // 保存响应返回前用户可能已经撤销或改到别处；旧请求的锚点只对当时那版正文有效。
        // 保存后的定位与聚焦外框只留给仍停在原字段上的保存，已经离开的字段不因保存回来重新描框。
        if (anchor && !quiet && stillCurrent) {
          setFlash({ anchor, token: Date.now() })
          if (focusRef.current === anchor) seek(anchor)
        }
      },
    }
  }

  const noteGenerated = useCallback((text: string) => {
    generatedTextRef.current = text
  }, [])

  const applyStage = useCallback(
    (stage: Stage, send: (stage: Stage, expectedRevision: string) => Promise<{ revision: string }>) =>
      saveAndStage((expectedRevision) => send(stage, expectedRevision)),
    [saveAndStage],
  )

  return {
    locked,
    title,
    digest,
    sourceUrl,
    cover,
    draft,
    meta,
    ship,
    applyMeta: (next: PublishMetaShot | ((current: PublishMetaShot) => PublishMetaShot), focus: string = FIELD_ANCHOR.meta) =>
      applyDoc({ meta: typeof next === 'function' ? next(metaRef.current) : next, focus }),
    flash,
    focus,
    previewRef,
    editRef,
    bodyApiRef,
    titleRef,
    digestRef,
    savedRef,
    canUndo,
    canRedo,
    saving,
    savedAt,
    note,
    showNote,
    applyDoc,
    applyDraft,
    applyUndo: history.undo,
    applyRedo: history.redo,
    updateTitle,
    seek,
    reveal,
    pickFromPreview,
    saveBody,
    remote,
    acceptRemote: () => {
      if (remote) adopt(remote)
    },
    keepMine: () => {
      if (!remote) return
      serverBaseRef.current = {
        title: remote.title,
        digest: remote.digest,
        sourceUrl: remote.sourceUrl ?? '',
        cover: remote.cover === undefined ? coverRef.current : coverOf(remote.cover),
        blocks: remote.blocks,
        meta: remote.meta ? metaOf(remote.meta) : serverBaseRef.current.meta,
        ship: remote.ship ?? serverBaseRef.current.ship,
      }
      save.resolveConflict(remote.revision, true)
      pinShipScroll()
      setRemote(null)
    },
    applyStage,
    saveNow,
    retry,
    generated,
    noteGenerated,
    dirty,
    revisions: revisionsBook.ui,
  }
}
