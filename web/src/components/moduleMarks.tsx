import type { ComponentType, SVGProps } from 'react'
import type { InsertableType } from '../../../src/core/bodyList.ts'
import { LineMark as Mark } from './lineMark.tsx'

/**
 * 正文模块名单的十枚图标，和阶段标记共用同一套页面几何：
 * 24 网格、1.6 描边、圆头圆角，图形都收在 3 到 21 的正方形附近。
 * 不直接用 Lucide 的字形，是因为各字形的墨迹占格并不一致：
 * H1/H2 和列表只占中间一小块，段落符号却顶满一格，排在一列里会显得忽大忽小。
 */

/** 章节：大写 H 与 1，字高拉满一格。 */
function SectionMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M4 4v16" />
      <path d="M11 4v16" />
      <path d="M4 12h7" />
      <path d="M16 8.5 19 6v14" />
    </Mark>
  )
}

/** 段落：沿用 Lucide Pilcrow 的段落符号，本身已顶满一格。 */
function ParagraphMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M13 4v16" />
      <path d="M17 4v16" />
      <path d="M19 4H9.5a4.5 4.5 0 0 0 0 9H13" />
    </Mark>
  )
}

/** 小标题：大写 H 与 2，字高与章节一致。 */
function HeadingMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M4 4v16" />
      <path d="M11 4v16" />
      <path d="M4 12h7" />
      <path d="M14.9 9.2C14.9 6.1 16.4 4 18.4 4 20 4 20.8 5.2 20.8 7.2 20.8 10.2 19.4 12.8 16.2 17.2L15.2 19H20.2" />
    </Mark>
  )
}

/** 名词：吊牌轮廓占满 18 方框，穿孔用实心点。 */
function TermMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M3 13.6V5a2 2 0 0 1 2-2h8.6c.6 0 1.1.2 1.5.6l7 7a2 2 0 0 1 0 2.8l-6.8 6.8a2 2 0 0 1-2.8 0l-7.5-7.5c-.4-.4-.6-.9-.6-1.5z" />
      <circle cx="8" cy="8" r=".8" fill="currentColor" stroke="none" />
    </Mark>
  )
}

/** 引用：一对开口引号，只描边不填色，外框与吊牌同高。 */
function QuoteMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M10.4 4.4H6.2A1.8 1.8 0 0 0 4.4 6.2v4.5a1.8 1.8 0 0 0 1.8 1.8h2.8c0 3.2-1.5 5.4-3.9 6.5" />
      <path d="M19.6 4.4h-4.2a1.8 1.8 0 0 0-1.8 1.8v4.5a1.8 1.8 0 0 0 1.8 1.8h2.8c0 3.2-1.5 5.4-3.9 6.5" />
    </Mark>
  )
}

/** 步骤：放大到和相邻图标同高的 1/2/3 有序列表，描边仍折算回 1.6。 */
function StepsMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <g transform="translate(11.5 12) scale(1.22) translate(-12 -12)" strokeWidth="1.31">
        <path d="M10 12h11" />
        <path d="M10 18h11" />
        <path d="M10 6h11" />
        <path d="M4 10h2" />
        <path d="M4 6h1v4" />
        <path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />
      </g>
    </Mark>
  )
}

/** 对照：沿用 Lucide Columns2 的双栏外框，18 方框。 */
function CompareMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M12 3v18" />
    </Mark>
  )
}

/** 代码：尖括号加斜线，纵向拉高到与其他图标一致的视觉高度。 */
function CodeMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M8.3 6.2 3.2 12l5.1 5.8" />
      <path d="M15.7 6.2 20.8 12l-5.1 5.8" />
      <path d="M13.9 4.6 10.1 19.4" />
    </Mark>
  )
}

/** 配图：沿用 Lucide Image 的 18 方框，山线与日点。 */
function FigureMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
    </Mark>
  )
}

/** 分割线：一条横线中间留出一枚小菱形，和配图的方框、代码的括号区分开。 */
function DividerMark(props: SVGProps<SVGSVGElement>) {
  return (
    <Mark {...props}>
      <path d="M3 12h6.6" />
      <path d="M14.4 12H21" />
      <path d="M12 9.4 14.6 12 12 14.6 9.4 12Z" />
    </Mark>
  )
}

export const MODULE_MARK: Record<InsertableType, ComponentType<SVGProps<SVGSVGElement>>> = {
  section: SectionMark,
  paragraph: ParagraphMark,
  heading: HeadingMark,
  term: TermMark,
  quote: QuoteMark,
  steps: StepsMark,
  compare: CompareMark,
  code: CodeMark,
  divider: DividerMark,
  figure: FigureMark,
}