import type { ComponentType, SVGProps } from 'react'
import { LineMark as Mark } from './lineMark.tsx'

/**
 * 正文卡片右上悬浮工具条的九枚线图标。
 * 与模块名单共用 24 网格、1.6 描边、圆头圆角；图形统一收在 4 到 20 的方框附近，
 * 不再直接套 Lucide 里占格和密度各不相同的字形（星标过密、列表过小、更换和版式过碎、垃圾桶偏大）。
 */

/** 写稿：一大一小两颗四角星，主星拉满与相邻图标同高。 */
function WriteMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M10.5 3.6c.8 4.5 2.4 6.1 6.9 6.9-4.5.8-6.1 2.4-6.9 6.9-.8-4.5-2.4-6.1-6.9-6.9 4.5-.8 6.1-2.4 6.9-6.9z" />
      <path d="M18 14.8c.3 1.8 1 2.5 2.8 2.8-1.8.3-2.5 1-2.8 2.8-.3-1.8-1-2.5-2.8-2.8 1.8-.3 2.5-1 2.8-2.8z" />
    </Mark>
  )
}

/** 插入：正十字占满 16 方框。 */
function InsertMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M12 4v16M4 12h16" />
    </Mark>
  )
}

/** 上移：竖轴加箭头，纵向占满 16 方框。 */
function MoveUpMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M12 20V4" />
      <path d="M5.5 10.5 12 4l6.5 6.5" />
    </Mark>
  )
}

/** 下移：上移的镜像。 */
function MoveDownMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M12 4v16" />
      <path d="M5.5 13.5 12 20l6.5-6.5" />
    </Mark>
  )
}

/** 列表样式：三行短点加横线，不画细小的数字。 */
function ListStyleMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M4 5h2M4 12h2M4 19h2" />
      <path d="M10 5h10M10 12h10M10 19h10" />
    </Mark>
  )
}

/** 更换类型：一右一左两支互换箭头，取代带虚线方框的碎字形。 */
function ConvertMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M4 9h16" />
      <path d="m15.5 4.5 5 4.5-5 4.5" />
      <path d="M20 15H4" />
      <path d="m8.5 10.5-5 4.5 5 4.5" />
    </Mark>
  )
}

/** 版式：一张圆角页面分出顶栏和左栏，表示版式分区。 */
function ThemeMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
      <path d="M3.5 9.5h17" />
      <path d="M9.5 9.5V20" />
    </Mark>
  )
}

/** 复制：前后两张错开的圆角纸片，图形收在 4 到 20 的方框里。 */
export function CopyMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <rect x="9.5" y="8.5" width="10.5" height="11.5" rx="2.2" />
      <path d="M6 15.5h-.5A1.5 1.5 0 0 1 4 14V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5" />
    </Mark>
  )
}

/** 删除：单层桶身加桶盖，和其余图标同宽同高。 */
function DeleteMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M4 7h16" />
      <path d="M9.5 7V4.5h5V7" />
      <path d="M6.2 7 7 19.5h10L17.8 7" />
      <path d="M10 11v5M14 11v5" />
    </Mark>
  )
}

export type ToolMarkName = 'write' | 'insert' | 'moveUp' | 'moveDown' | 'listStyle' | 'convert' | 'theme' | 'remove'

export const TOOL_MARK: Record<ToolMarkName, ComponentType<SVGProps<SVGSVGElement>>> = {
  write: WriteMark,
  insert: InsertMark,
  moveUp: MoveUpMark,
  moveDown: MoveDownMark,
  listStyle: ListStyleMark,
  convert: ConvertMark,
  theme: ThemeMark,
  remove: DeleteMark,
}