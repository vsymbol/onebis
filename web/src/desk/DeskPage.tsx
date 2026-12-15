import type { ReactNode } from 'react'
import { PreviewToggle } from '../components/PreviewToggle.tsx'
import { DeskPaneShell, DeskPanes } from './DeskPanes.tsx'
import { DeskPreviewEmpty } from './DeskPreviewEmpty.tsx'
import { deskPaneProps, type ChannelFrame } from './useChannelDesk.tsx'

/**
 * 稿件台的外层：左稿单、中编辑、右空预览。
 * 公众号、出箱各产线与视频稿都走这一层，平台只换中栏内容。
 */
export function DeskPageFrame({
  frame,
  list,
  previewOpen,
  onTogglePreview,
  pending = false,
  children,
}: {
  frame: ChannelFrame
  list: ReactNode
  previewOpen: boolean
  onTogglePreview: () => void
  pending?: boolean
  children: ReactNode
}) {
  return (
    <DeskPanes
      {...deskPaneProps(frame, list)}
      previewOpen={previewOpen}
      onTogglePreview={onTogglePreview}
      preview={<DeskPreviewEmpty pending={pending} />}
    >
      {children}
    </DeskPanes>
  )
}

/** 没有可打开的稿件时，中栏沿用稿纸页头的槽位和高度。 */
export function DeskMiddlePane({
  label,
  previewOpen,
  onTogglePreview,
  children,
}: {
  label: ReactNode
  previewOpen: boolean
  onTogglePreview: () => void
  children: ReactNode
}) {
  return (
    <DeskPaneShell label={label} actions={<PreviewToggle open={previewOpen} onToggle={onTogglePreview} />}>
      {children}
    </DeskPaneShell>
  )
}
