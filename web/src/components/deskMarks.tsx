import type { ComponentType, ReactNode, SVGProps } from 'react'
import { LineMark as Mark } from './lineMark.tsx'
import { CopyMark } from './toolMarks.tsx'

/**
 * 稿件台界面外壳的线图标集：顶栏、正文卡片页边、查找栏、版本列表、预览控件和发布记录共用。
 * 与模块菜单、悬浮工具条同一套页面几何：24 网格、1.6 描边、圆头圆角，图形收在 4 到 20 的方框里；尺寸按位置取 12、14、16 像素，空态大图标取 24 像素。
 * Lucide 留在平台手机预览里模拟第三方界面，不再和稿件台自己的图标混排。
 */

/** 沿用 24 网格字形时按比例缩放，并补偿描边，视觉线宽仍是 1.6。 */
function Scaled({ scale, children }: { scale: number; children: ReactNode }) {
  return (
    <g transform={`translate(12 12) scale(${scale}) translate(-12 -12)`} strokeWidth={1.6 / scale}>
      {children}
    </g>
  )
}

function UndoMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </Mark>
  )
}

function RedoMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </Mark>
  )
}

function HistoryMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <Scaled scale={0.9}>
        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5" />
        <path d="M12 7v5l4 2" />
      </Scaled>
    </Mark>
  )
}

function FocusMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M4 9V6a2 2 0 0 1 2-2h3" />
      <path d="M15 4h3a2 2 0 0 1 2 2v3" />
      <path d="M20 15v3a2 2 0 0 1-2 2h-3" />
      <path d="M9 20H6a2 2 0 0 1-2-2v-3" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
    </Mark>
  )
}

function MoreMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </Mark>
  )
}

function PreviewMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
      <path d="M14.5 4v16" />
    </Mark>
  )
}

function GripMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      {[9, 15].map((x) =>
        [6, 12, 18].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="currentColor" stroke="none" />),
      )}
    </Mark>
  )
}

function LockMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
      <circle cx="12" cy="15.2" r="1.1" fill="currentColor" stroke="none" />
    </Mark>
  )
}

function CheckMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M20 6 9 17l-5-5" />
    </Mark>
  )
}

function CircleMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <circle cx="12" cy="12" r="7.8" />
    </Mark>
  )
}

function ChevronDownMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="m6 9 6 6 6-6" />
    </Mark>
  )
}

function ChevronUpMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="m6 15 6-6 6 6" />
    </Mark>
  )
}

function ChevronRightMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="m9 6 6 6-6 6" />
    </Mark>
  )
}

function CloseMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Mark>
  )
}

function SearchMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.2 16.2 3.8 3.8" />
    </Mark>
  )
}

function ChevronLeftMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="m15 6-6 6 6 6" />
    </Mark>
  )
}

function ExternalLinkMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M13 4h7v7" />
      <path d="M20 4 11 13" />
      <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </Mark>
  )
}

function SpinnerMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M20 12a8 8 0 1 1-4-6.93" />
    </Mark>
  )
}

function UploadMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M12 16V4" />
      <path d="m7 9 5-5 5 5" />
      <path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
    </Mark>
  )
}

function LinkMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <Scaled scale={0.8}>
        <path d="M9 17H7A5 5 0 0 1 7 7h2" />
        <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
        <path d="M8 12h8" />
      </Scaled>
    </Mark>
  )
}

function ChartMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M5 20V13" />
      <path d="M12 20V4" />
      <path d="M19 20V9" />
    </Mark>
  )
}

function AlertMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5v5" />
      <circle cx="12" cy="16" r=".9" fill="currentColor" stroke="none" />
    </Mark>
  )
}

function HashMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M5 9h14M5 15h14" />
      <path d="M10 4 8 20M16 4l-2 16" />
    </Mark>
  )
}

function AtMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <Scaled scale={0.8}>
        <circle cx="12" cy="12" r="4" />
        <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" />
      </Scaled>
    </Mark>
  )
}

function FolderOpenMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <Scaled scale={0.8}>
        <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
      </Scaled>
    </Mark>
  )
}

function BookOpenMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M12 6.5C10.5 5.2 8.3 4.5 4.5 4.5v13c3.8 0 6 .7 7.5 2 1.5-1.3 3.7-2 7.5-2v-13c-3.8 0-6 .7-7.5 2Z" />
      <path d="M12 6.5v13" />
    </Mark>
  )
}

function FileTextMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M13.5 4H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5Z" />
      <path d="M13.5 4v3.5a2 2 0 0 0 2 2H19.5" />
      <path d="M8.5 13h7M8.5 16.5h5" />
    </Mark>
  )
}

function PanelLeftMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
      <path d="M9.5 4v16" />
    </Mark>
  )
}

function ExpandMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M14 4h6v6" />
      <path d="M10 20H4v-6" />
      <path d="M20 4l-6 6" />
      <path d="M4 20l6-6" />
    </Mark>
  )
}

function ShrinkMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M10 4H4v6" />
      <path d="M14 20h6v-6" />
      <path d="M4 4l6 6" />
      <path d="M20 20l-6-6" />
    </Mark>
  )
}

export const DESK_MARK = {
  undo: UndoMark,
  redo: RedoMark,
  history: HistoryMark,
  focus: FocusMark,
  more: MoreMark,
  preview: PreviewMark,
  panelLeft: PanelLeftMark,
  bookOpen: BookOpenMark,
  fileText: FileTextMark,
  grip: GripMark,
  lock: LockMark,
  check: CheckMark,
  circle: CircleMark,
  chevronDown: ChevronDownMark,
  chevronUp: ChevronUpMark,
  chevronRight: ChevronRightMark,
  chevronLeft: ChevronLeftMark,
  externalLink: ExternalLinkMark,
  close: CloseMark,
  search: SearchMark,
  spinner: SpinnerMark,
  upload: UploadMark,
  link: LinkMark,
  chart: ChartMark,
  alert: AlertMark,
  hash: HashMark,
  at: AtMark,
  folderOpen: FolderOpenMark,
  expand: ExpandMark,
  shrink: ShrinkMark,
  copy: CopyMark,
} satisfies Record<string, ComponentType<SVGProps<SVGSVGElement>>>
