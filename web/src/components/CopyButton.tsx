import { useState } from 'react'
import { DESK_MARK } from './deskMarks.tsx'
import { useCopy } from '../lib/locale.tsx'
import { Button, type ButtonSize, type ButtonVariant } from '../ui/Button'
import { Tip } from '../ui/Tooltip.tsx'
import { notifyCopied, notifyCopyFailed } from '../lib/copyFeedback.ts'
import { prefersReducedMotion } from '../lib/motion.ts'

export function CopyButton({
  variant = 'secondary',
  size = 'sm',
  className,
  disabled,
  idle,
  tip,
  ariaLabel,
  title,
  onCopy,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
  disabled: boolean
  idle: string
  /** 停用时的说明。停用按钮本身接不到悬停，所以套在外层。 */
  tip?: string
  /** 可见文案只有“复制”时，给读屏和悬停提示补全复制对象。 */
  ariaLabel?: string
  title?: string
  onCopy: () => Promise<void>
}) {
  const copy = useCopy()
  const [phase, setPhase] = useState<'idle' | 'working'>('idle')
  const [shake, setShake] = useState(0)
  const button = (
    <Button
      variant={variant}
      size={size}
      className={shake > 0 ? [className, 'copy-shake'].filter(Boolean).join(' ') : className}
      disabled={disabled || phase === 'working'}
      aria-label={ariaLabel}
      title={title}
      aria-live="polite"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && shake > 0) setShake(0)
      }}
      onClick={() => {
        void (async () => {
          setPhase('working')
          try {
            await onCopy()
            setPhase('idle')
            notifyCopied()
          } catch (error) {
            setPhase('idle')
            if (!prefersReducedMotion()) setShake((n) => n + 1)
            notifyCopyFailed(error)
          }
        })()
      }}
    >
      {phase === 'working' ? (
        <DESK_MARK.spinner aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
      ) : (
        <DESK_MARK.copy className="size-3.5" aria-hidden />
      )}
      {phase === 'working' ? copy.copying : idle}
    </Button>
  )
  if (!tip) return button
  return <Tip trigger={<span className="inline-flex">{button}</span>}>{tip}</Tip>
}