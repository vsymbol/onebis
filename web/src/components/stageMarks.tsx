import type { ReactNode, SVGProps } from 'react'

/**
 * 阶段标记是品牌件，保留自绘。四枚都落在 24 网格里，描边 1.6，与 Lucide 同一套几何。
 * 图形落在 3 到 21 的正方形里，和 Lucide 的常见占格一致。
 */
function Mark({ children, className, ...rest }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      {...rest}
      className={className}
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  )
}

/** 起草：稿纸折了一角，一条闭合轮廓占满一格，纸面不填色。 */
export function DraftMark() {
  return (
    <Mark className="status-icon">
      <path d="M3 3h9.2L21 12.2V21H3Z" />
    </Mark>
  )
}

/** 审校：空镜占满一格，短柄收在右下角，镜片不填色。 */
export function ReviewMark() {
  return (
    <Mark className="status-icon">
      <circle cx="11" cy="11" r="7.7" />
      <path d="m16.4 16.4 4.6 4.6" />
    </Mark>
  )
}

/** 发布：线框飞机，沿用选型页发送键的路径，机头朝右上，机身不填色。 */
export function PublishMark() {
  return (
    <Mark className="status-icon">
      <path d="M21.7 3.6 2.3 11.7 7.7 14.1 8.7 18.6 11.7 16.7 17.4 20.5Z" />
    </Mark>
  )
}

/** 全部：三道横线，宽和高都落在同一块正方形里。 */
export function AllMark() {
  return (
    <Mark className="status-icon">
      <path d="M3 3h18M3 12h18M3 21h18" />
    </Mark>
  )
}
