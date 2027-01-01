import { useLayoutEffect, useRef, useState, type ComponentType, type ReactNode, type SVGProps } from 'react'
import { Menu } from '@base-ui/react/menu'
import { DESK_MARK } from '../components/deskMarks.tsx'
import { RevisionPanel } from '../editor/RevisionPanel.tsx'
import type { RevisionUi } from '../editor/useRevisionBook.ts'
import { SaveStatusLine } from '../components/saveStatus.tsx'
import type { RemoteShot } from '../editor/RemoteDiff.tsx'
import { FindBar } from '../components/FindBar.tsx'
import { StatusPicker } from '../components/StatusBadge.tsx'
import { PreviewToggle } from '../components/PreviewToggle.tsx'
import { useCopy } from '../lib/locale.tsx'
import { emitDeskCommand } from '../lib/deskCommand.ts'
import { useFocusMode } from '../lib/focusMode.ts'
import { nudgeElement } from '../lib/motion.ts'
import type { Stage } from '../../../src/core/status.ts'
import { EditorHeader } from '../editor/EditorHeader.tsx'
import type { Block } from '../../../src/core/blocks.ts'
import type { Readiness } from '../../../src/core/exportGate.ts'
import { exportHold } from '../../../src/core/exportGate.ts'
import { ReadinessPanel } from '../editor/ReadinessPanel.tsx'
import { Tip } from '../ui/Tooltip.tsx'
import { Kbd } from '../ui/Kbd.tsx'
import { MenuItem, MenuShell } from '../ui/Menu'
import { DeletePieceDialog, type PieceTarget } from './DeletePieceDialog.tsx'
import { AiDraftOverlay, AiDraftTrigger } from '../components/AiDraft.tsx'
import { useAiDraftSession } from '../lib/aiDraft.ts'
import { DocScrollMarks } from './DocScrollMarks.tsx'
import type { OutlineSection } from './outline.ts'

type Tool = {
  key: string
  label: string
  title: string
  disabled: boolean
  pressed?: boolean
  icon: ComponentType<SVGProps<SVGSVGElement>>
  onClick: () => void
}

export type DocHeaderProps = {
  file: string
  saving: boolean
  note: { text: string; error: boolean }
  onRetry?: () => void
  onSaveNow?: () => void
  savedAt?: number | null
  conflict?: boolean
  remote?: RemoteShot | null
  local?: RemoteShot
  onLoadRemote?: () => void
  onKeepMine?: () => void
  history?: {
    canUndo: boolean
    canRedo: boolean
    onUndo: () => void
    onRedo: () => void
    disabled?: boolean
  }
  /** 本地稿、版本列表和差异恢复。各产线传同一套。 */
  revisions?: RevisionUi
  readiness?: Readiness | null
  /** 面板第一行的平台名，例如「公众号」。 */
  readinessLabel?: string
  /** 未保存写在清单上面，不计入 N/M。 */
  unsaved?: boolean
  blocks?: readonly Block[]
  onJump?: (anchor: string) => void
  stage?: {
    value: Stage
    disabled?: boolean
    onChange: (stage: Stage) => void
    publishedAt?: string | null
    behind?: boolean
  }
  /** 主操作，排在左列阶段和发布说明的右侧。 */
  extra?: ReactNode
  /** 底部阅读状态，固定在正文栏下沿，不随正文滚动。 */
  footer?: ReactNode
  /** 当前这篇稿。删除整篇只出现在「更多」底部。 */
  piece: PieceTarget
  previewOpen: boolean
  onTogglePreview: () => void
  /** 正文。页头和正文拆到正文栏的两行。 */
  children?: ReactNode
  /** 稿单目录的同一组章节；滚动条出现时在轨道上显示章节号刻度。 */
  outline?: {
    sections: readonly OutlineSection[]
    current?: string
    onPick: (anchor: string) => void
    /** 窗口化正文按锚点给出相对滚动内容上沿的偏移，未挂载的章节也能落在轨道上。 */
    anchorTop?: (anchor: string) => number | null
  }
}

/**
 * 正文栏页头分三列。左列是阶段、发布说明和复制。中列是撤销、重做、版本和保存状态。
 * 右列是缺少项、预览和更多。保存状态紧挨在版本右侧，占位固定，只换文字。
 * 顶栏放不下对称三列时左列按内容保底、右列让宽，避免阶段、AI 成稿与复制全文被裁切；窄于 720px 时撤销、重做和版本收进「更多」，保存状态仍留在中列。
 * 阅读统计放在正文栏底部状态栏，和保存状态分开。删除整篇只在「更多」菜单底部，用红字。
 */
export function DocHeader({
  file,
  saving,
  note,
  onRetry,
  onSaveNow,
  savedAt,
  conflict,
  remote,
  local,
  onLoadRemote,
  onKeepMine,
  history,
  revisions,
  readiness,
  readinessLabel,
  unsaved,
  blocks,
  onJump,
  stage,
  extra,
  footer,
  piece,
  previewOpen,
  onTogglePreview,
  children,
  outline,
}: DocHeaderProps) {
  const copy = useCopy()
  const focusActive = useFocusMode()
  const aiDraft = useAiDraftSession(piece.line, piece.id)
  const aiRunning = aiDraft?.phase === 'running'
  const headRef = useRef<HTMLDivElement>(null)
  const [folded, setFolded] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [checkSignal, setCheckSignal] = useState(0)
  const blockedRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const head = headRef.current
    const lead = head?.querySelector('.ship-head-lead')
    if (!head || !(lead instanceof HTMLElement)) return
    const read = () => {
      const style = getComputedStyle(lead)
      setFolded(style.getPropertyValue('--ship-folded').trim() === '1')
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(head)
    return () => observer.disconnect()
  }, [])

  const tools: Tool[] = []
  if (history) {
    tools.push({
      key: 'undo',
      label: copy.wechat.undo,
      title: copy.wechat.undoTitle,
      disabled: Boolean(history.disabled) || !history.canUndo || aiRunning,
      icon: DESK_MARK.undo,
      onClick: history.onUndo,
    })
    tools.push({
      key: 'redo',
      label: copy.wechat.redo,
      title: copy.wechat.redoTitle,
      disabled: Boolean(history.disabled) || !history.canRedo || aiRunning,
      icon: DESK_MARK.redo,
      onClick: history.onRedo,
    })
  }
  if (revisions) {
    tools.push({
      key: 'versions',
      label: copy.revisions.versions,
      title: copy.revisions.versionsTitle,
      disabled: Boolean(revisions.disabled) || aiRunning,
      pressed: revisions.open,
      icon: DESK_MARK.history,
      onClick: revisions.toggle,
    })
  }
  const hold = exportHold(readiness)
  const gapHold = hold === 'incomplete' ? copy.check.blocked : hold === 'unreadable' ? copy.check.unparsed : ''
  const lead = (
    <>
      {stage ? (
        <span className="ship-head-stage">
          <StatusPicker
            value={stage.value}
            // 停用会换成带阶段图标的只读签。保存进行中仍留原来的选择按钮；AI 成稿运行中也锁住阶段。
            disabled={(stage.disabled && !saving) || aiRunning}
            onChange={stage.onChange}
          />
        </span>
      ) : null}
      {stage?.behind ? <span className="ship-head-note muted">{copy.stage.behind}</span> : null}
      {extra || stage?.value === 'draft' ? (
        <div className="ship-head-primary">
          {stage?.value === 'draft' ? (
            <AiDraftTrigger piece={piece} disabled={Boolean(stage.disabled && !saving)} />
          ) : null}
          {gapHold ? (
            <Tip
              trigger={
                <span
                  ref={blockedRef}
                  className="inline-flex ship-head-hold"
                  onClick={() => setCheckSignal((n) => n + 1)}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return
                    nudgeElement(blockedRef.current)
                  }}
                >
                  {extra}
                </span>
              }
            >
              {gapHold}
            </Tip>
          ) : extra}
        </div>
      ) : null}
    </>
  )
  const historyTools = tools.length > 0 ? (
    <div className="ship-history">
      {tools.map((tool) => {
        const Icon = tool.icon
        return (
          <button
            key={tool.key}
            data-tool={tool.key}
            type="button"
            className="icon-btn"
            disabled={tool.disabled}
            aria-label={tool.label}
            aria-expanded={tool.pressed}
            title={tool.title}
            onClick={tool.onClick}
          >
            <Icon aria-hidden />
          </button>
        )
      })}
    </div>
  ) : null
  const center = (
    <>
      {folded ? null : historyTools}
      <SaveStatusLine
        file={file}
        saving={saving}
        note={note}
        onRetry={onRetry}
        savedAt={savedAt}
        conflict={conflict}
        remote={remote}
        local={local}
        onLoadRemote={onLoadRemote}
        onKeepMine={onKeepMine}
        onSaveNow={onSaveNow}
      />
    </>
  )
  const overflow = folded && tools.length > 0
  const actions = (
    <>
      {readiness ? (
        <ReadinessPanel
          readiness={readiness}
          lineLabel={readinessLabel ?? ''}
          unsaved={unsaved}
          blocks={blocks}
          onJump={onJump}
          openSignal={checkSignal}
        />
      ) : null}
      <button
        type="button"
        className={focusActive ? 'icon-btn focus-toggle-btn focus-exit-btn' : 'icon-btn focus-toggle-btn'}
        aria-label={focusActive ? copy.focus.exit : copy.focus.enter}
        aria-pressed={focusActive}
        aria-keyshortcuts={focusActive ? 'Escape' : undefined}
        title={focusActive ? copy.focus.exit : copy.focus.enter}
        onClick={() => emitDeskCommand('focus')}
      >
        <DESK_MARK.focus aria-hidden />
        {focusActive ? (
          <>
            <span className="focus-exit-label">{copy.focus.exit}</span>
            <Kbd>Esc</Kbd>
          </>
        ) : null}
      </button>
      <PreviewToggle open={previewOpen} onToggle={onTogglePreview} />
      <div className="ship-head-more">
        <MenuShell
          trigger={
            <Menu.Trigger className="icon-btn" aria-label={copy.more}>
              <DESK_MARK.more aria-hidden />
            </Menu.Trigger>
          }
          label={copy.more}
        >
          {folded
            ? tools.map((tool) => (
                <MenuItem key={tool.key} disabled={tool.disabled} onClick={tool.onClick}>
                  {tool.label}
                </MenuItem>
              ))
            : null}
          {overflow ? <div className="menu-sep" role="separator" /> : null}
          <MenuItem className="is-danger" disabled={aiRunning} onClick={() => setConfirmDelete(true)}>
            {copy.deletePiece.action}
          </MenuItem>
        </MenuShell>
      </div>
    </>
  )
  return (
    <>
      <EditorHeader
        headRef={headRef}
        folded={folded}
        lead={lead}
        center={center}
        actions={actions}
      />
      <div className="ship-column">
        <FindBar />
        {revisions ? <RevisionPanel revisions={revisions} /> : null}
        {children}
        {outline ? (
          <DocScrollMarks
            key={file}
            sections={outline.sections}
            current={outline.current}
            onPick={outline.onPick}
            anchorTop={outline.anchorTop}
            jumpLabel={copy.jumpSection}
          />
        ) : null}
        {footer ? <div className="ship-statusbar">{footer}</div> : null}
      </div>
      <DeletePieceDialog piece={piece} open={confirmDelete} onOpenChange={setConfirmDelete} />
      {stage?.value === 'draft' ? <AiDraftOverlay piece={piece} /> : null}
    </>
  )
}
