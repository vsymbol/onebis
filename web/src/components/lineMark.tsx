import type { ReactNode, SVGProps } from 'react'

/**
 * 界面线图标的统一底座：24 网格、1.6 描边、圆头圆角。
 * 阶段标记、模块名单、悬浮工具条和稿件台界面外壳的自绘图标都走这里，保证尺寸、线宽和端点一致。
 */
export function LineMark({ children, ...rest }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      {...rest}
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