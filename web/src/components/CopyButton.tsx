import { useEffect, useState } from 'react'
import { Check, Copy, LoaderCircle } from 'lucide-react'
import { useCopy } from '../lib/locale.tsx'
import { Button, type ButtonSize, type ButtonVariant } from '../ui/Button'
import { Tip } from '../ui/Tooltip.tsx'
import { notifyCopied, notifyCopyFailed } from '../lib/copyFeedback.ts'

export function CopyButton({
  variant = 'secondary',
  size = 'sm',
  className,
  disabled,
  idle,
  working,
  done,
  tip,
  onCopy,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
  disabled: boolean
  idle: string
  working?: string
  /** 仅用于下载等非文本动作；文本复制的成功提示统一走全局消息条。 */
  done?: string
  /** 停用时的说明。停用按钮本身接不到悬停，所以套在外层。 */
  tip?: string
  onCopy: () => Promise<void>
}) {
  const copy = useCopy()
  const workingLabel = working ?? copy.copying
  const doneLabel = done ?? idle
  const isDownload = Boolean(done)
  const [phase, setPhase] = useState<'idle' | 'working' | 'done'>('idle')
  useEffect(() => {
    if (phase !== 'done') return
    const timer = window.setTimeout(() => setPhase('idle'), 1600)
    return () => window.clearTimeout(timer)
  }, [phase])
  const label = phase === 'working' ? workingLabel : phase === 'done' ? doneLabel : idle
  const button = (
    <Button
      variant={variant}
      size={size}
      className={className}
      disabled={disabled || phase === 'working'}
      aria-live="polite"
      onClick={() => {
        void (async () => {
          setPhase('working')
          try {
            await onCopy()
            if (isDownload) setPhase('done')
            else {
              setPhase('idle')
              notifyCopied()
            }
          } catch (error) {
            setPhase('idle')
            if (!isDownload) notifyCopyFailed(error)
          }
        })()
      }}
    >
      {phase === 'done' ? (
        <Check className="size-3.5" aria-hidden />
      ) : phase === 'working' ? (
        <LoaderCircle aria-hidden className="copy-spin size-3.5" />
      ) : (
        <Copy className="size-3.5" aria-hidden />
      )}
      {label}
    </Button>
  )
  if (tip === undefined) return button
  // 保存状态会让提示在有无之间变化；保持同一棵 Tooltip 树，避免按钮随保存反复重挂载。
  return <Tip trigger={<span className="inline-flex">{button}</span>} disabled={!tip}>{tip}</Tip>
}
