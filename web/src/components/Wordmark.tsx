import type { CSSProperties } from 'react'
import { cn } from '../ui/cn'

const WORDMARK = Array.from('onebis')

interface WordmarkProps {
  className?: string
  /** 启动欢迎层逐字动画：每个字母挂上 launch-letter 与 --i。 */
  animated?: boolean
}

/** 六字母小写文字标：one 用正文色，bis 用书封蓝；字重与字距由主题令牌定义。 */
export function Wordmark({ className, animated = false }: WordmarkProps) {
  return (
    <span className={cn('wordmark', className)}>
      {WORDMARK.map((letter, index) => (
        <span
          key={index}
          className={cn('wordmark-letter', index >= 3 && 'is-accent', animated && 'launch-letter')}
          style={animated ? ({ '--i': index } as CSSProperties) : undefined}
        >
          {letter}
        </span>
      ))}
    </span>
  )
}