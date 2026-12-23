import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Menu } from '@base-ui/react/menu'
import { Ellipsis, Focus, History, Redo2, Undo2 } from 'lucide-react'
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
import { exportHold } from '../../../src/core/exportHold.ts'
import { ReadinessPanel } from '../editor/ReadinessPanel.tsx'
import { Tip } from '../ui/Tooltip.tsx'
import { Kbd } from '../ui/Kbd.tsx'
import { DeletePieceDialog, type PieceTarget } from './DeletePieceDialog.tsx'

const MENU_ITEM = 'menu-hit cursor-default px-2 py-1.5 text-sm data-[disabled]:text-disabled'

type Tool = {
  key: string
  label: string
  title: string
  disabled: boolean
  pressed?: boolean
  icon: typeof Undo2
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
  /** 实时状态，排在右列预览按钮的左侧。 */
  status?: ReactNode
  /** 当前这篇稿。删除整篇只出现在「更多」底部。 */
  piece: PieceTarget
  previewOpen: boolean
  onTogglePreview: () => void
  /** 稿纸正文。页头和正文拆到同一张稿纸的两行。 */
  children?: ReactNode
}

/**
 * 稿纸页头分三列。左列是阶段、发布说明和复制。中列是撤销、重做、版本和保存状态。
 * 右列是缺少项、实时状态、预览和更多。保存状态紧挨在版本右侧，占位固定，只换文字。
 * 顶栏窄于 600px 时，撤销、重做和版本收进「更多」，保存状态仍留在中列。
 * 删除整篇只在这个菜单底部，用红字。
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
  status,
  piece,
  previewOpen,
  onTogglePreview,
  children,
}: DocHeaderProps) {
  const copy = useCopy()
  const focusActive = useFocusMode()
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
      disabled: Boolean(history.disabled) || !history.canUndo,
      icon: Undo2,
      onClick: history.onUndo,
    })
    tools.push({
      key: 'redo',
      label: copy.wechat.redo,
      title: copy.wechat.redoTitle,
      disabled: Boolean(history.disabled) || !history.canRedo,
      icon: Redo2,
      onClick: history.onRedo,
    })
  }
  if (revisions) {
    tools.push({
      key: 'versions',
      label: copy.revisions.versions,
      title: copy.revisions.versionsTitle,
      disabled: Boolean(revisions.disabled),
      pressed: revisions.open,
      icon: History,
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
            // 停用会换成带圆点的文字。保存进行中仍留原来的选择按钮。
            disabled={stage.disabled && !saving}
            onChange={stage.onChange}
          />
        </span>
      ) : null}
      {stage?.behind ? <span className="ship-head-note muted">{copy.stage.behind}</span> : null}
      {extra ? (
        <div className="ship-head-primary">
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
      {status}
      <button
        type="button"
        className={focusActive ? 'icon-btn focus-exit-btn' : 'icon-btn'}
        aria-label={focusActive ? copy.focus.exit : copy.focus.enter}
        aria-pressed={focusActive}
        aria-keyshortcuts={focusActive ? 'Escape' : undefined}
        title={focusActive ? copy.focus.exit : copy.focus.enter}
        onClick={() => emitDeskCommand('focus')}
      >
        <Focus aria-hidden />
        {focusActive ? (
          <>
            <span className="focus-exit-label">{copy.focus.exit}</span>
            <Kbd>Esc</Kbd>
          </>
        ) : null}
      </button>
      <PreviewToggle open={previewOpen} onToggle={onTogglePreview} />
      <div className="ship-head-more">
        <Menu.Root>
          <Menu.Trigger className="icon-btn" aria-label={copy.more}>
            <Ellipsis aria-hidden />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={6}>
              <Menu.Popup className="menu-popup">
                {folded
                  ? tools.map((tool) => (
                      <Menu.Item
                        key={tool.key}
                        className={MENU_ITEM}
                        disabled={tool.disabled}
                        onClick={tool.onClick}
                      >
                        {tool.label}
                      </Menu.Item>
                    ))
                  : null}
                {overflow ? <div className="menu-sep" role="separator" /> : null}
                <Menu.Item
                  className={`${MENU_ITEM} is-danger`}
                  onClick={() => setConfirmDelete(true)}
                >
                  {copy.deletePiece.action}
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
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
      </div>
      <DeletePieceDialog piece={piece} open={confirmDelete} onOpenChange={setConfirmDelete} />
    </>
  )
}
