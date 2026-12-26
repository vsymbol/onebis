import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { DESK_MARK } from '../components/deskMarks.tsx'
import { useCopy } from '../lib/locale.tsx'
import { cssTimeMs } from '../lib/motion.ts'

/** 反馈气泡停留多久由主题变量 --duration-toast 决定，样式表与卸载定时器读同一个值。 */
function toastLifeMs(): number {
  return cssTimeMs('--duration-toast', 1800)
}

/** 预览里的模拟互动只存在于当前稿件、当前场景，不写入稿件，也不产生公开计数。 */
type PreviewNotice = { id: number; message: string }

type PreviewInteraction = {
  active: Record<string, boolean>
  notice: PreviewNotice | null
  toggle: (action: string, label?: string) => void
  toggleFollow: (action?: string) => void
  notify: (message: string) => void
}

const InteractionContext = createContext<PreviewInteraction | null>(null)

export function PreviewInteractionProvider({ children, resetKey = '' }: { children: ReactNode; resetKey?: string }) {
  const copy = useCopy().platformPreview
  const [active, setActive] = useState<Record<string, boolean>>({})
  const [notice, setNotice] = useState<PreviewNotice | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const noticeId = useRef(0)

  useEffect(() => {
    setActive({})
    setNotice(null)
  }, [resetKey])

  useEffect(() => () => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
  }, [])

  const notify = useCallback((message: string) => {
    noticeId.current += 1
    setNotice({ id: noticeId.current, message })
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), toastLifeMs())
  }, [])

  const toggle = useCallback((action: string, label = action) => {
    const next = !active[action]
    setActive((value) => ({ ...value, [action]: !value[action] }))
    notify(next ? copy.activeFeedback(label) : copy.inactiveFeedback(label))
  }, [active, copy, notify])

  const toggleFollow = useCallback((action = 'author-follow') => {
    const next = !active[action]
    setActive((value) => ({ ...value, [action]: next }))
    notify(next ? copy.followed : copy.unfollowed)
  }, [active, copy, notify])

  const value = useMemo<PreviewInteraction>(() => ({
    active,
    notice,
    toggle,
    toggleFollow,
    notify,
  }), [active, notice, toggle, toggleFollow, notify])

  return (
    <InteractionContext.Provider value={value}>
      {children}
    </InteractionContext.Provider>
  )
}

export function usePreviewInteraction(): PreviewInteraction {
  const value = useContext(InteractionContext)
  if (!value) throw new Error('Preview actions require PreviewInteractionProvider')
  return value
}

export type PreviewFeedbackKind = 'comment' | 'repost' | 'share' | 'preview'

/** 互动按钮的语义类型，决定点亮后使用哪个平台的互动色。 */
export type PreviewActionKind = 'like' | 'save' | 'love' | 'agree' | 'oppose'

type ActionButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  icon?: ReactNode
  action?: string
  active?: boolean
  showLabel?: boolean
  onActivate?: () => void
  feedback?: PreviewFeedbackKind
  fillActive?: boolean
  /** 激活后替换 children 的内容，例如把零互动文案换成计数。 */
  activeChildren?: ReactNode
  kind?: PreviewActionKind
}

/** 所有非跳转操作统一使用真实 button；选中态和反馈由 Provider 提供。 */
export function PreviewActionButton({
  label,
  icon,
  action = label,
  active,
  showLabel = icon == null,
  className = '',
  onActivate,
  feedback,
  fillActive = false,
  activeChildren,
  kind,
  children,
  onClick,
  ...props
}: ActionButtonProps) {
  const interaction = usePreviewInteraction()
  const copy = useCopy().platformPreview
  const feedbackCopy: Record<PreviewFeedbackKind, string> = {
    comment: copy.commentFeedback,
    repost: copy.repostFeedback,
    share: copy.shareFeedback,
    preview: copy.previewOnlyFeedback,
  }
  const message = feedback ? feedbackCopy[feedback] : undefined
  const selected = active ?? (!feedback && !onActivate && Boolean(interaction.active[action]))
  const activate = message ? () => interaction.notify(message) : onActivate
  return (
    <button
      type="button"
      className={`preview-action-button${selected ? ' is-active' : ''} ${className}`.trim()}
      aria-label={label}
      aria-pressed={active !== undefined || (!feedback && !onActivate) ? selected : undefined}
      data-preview-feedback={message}
      data-preview-feedback-kind={feedback}
      data-preview-toggle={!feedback && !onActivate && active === undefined ? 'true' : undefined}
      data-preview-action={action}
      data-preview-fill={fillActive ? 'true' : undefined}
      data-preview-kind={kind}
      data-active={selected ? 'true' : undefined}
      onClick={(event) => {
        event.stopPropagation()
        if (activate) activate()
        else interaction.toggle(action, label)
        onClick?.(event)
      }}
      {...props}
    >
      {icon}
      {selected && activeChildren !== undefined ? activeChildren : children}
      {showLabel ? <span className="preview-action-text">{label}</span> : null}
    </button>
  )
}

export function PreviewFollowButton({ className = '', labels, action = 'author-follow' }: { className?: string; labels?: { follow?: string; following?: string }; action?: string }) {
  const { active, toggleFollow } = usePreviewInteraction()
  const copy = useCopy().platformPreview
  const following = Boolean(active[action])
  const followLabel = labels?.follow ?? copy.follow
  const followingLabel = labels?.following ?? copy.followedLabel
  return (
    <button
      type="button"
      className={`preview-follow-button${following ? ' is-following' : ''} ${className}`.trim()}
      aria-pressed={following}
      data-preview-action={action}
      onClick={(event) => { event.stopPropagation(); toggleFollow(action) }}
    >
      {following ? followingLabel : followLabel}
    </button>
  )
}

export function PreviewCommentEntry({ placeholder }: { placeholder?: string }) {
  const copy = useCopy().platformPreview
  const { notify } = usePreviewInteraction()
  return (
    <button
      type="button"
      className="preview-comment-entry"
      data-preview-feedback={copy.commentFeedback}
      data-preview-feedback-kind="comment"
      onClick={(event) => { event.stopPropagation(); notify(copy.commentFeedback) }}
    >
      <span>{placeholder ?? copy.commentPlaceholder}</span>
    </button>
  )
}

export function PreviewFeedback() {
  const { notice } = usePreviewInteraction()
  // key 让连续点击同一条反馈也重新播放一次入场，像游戏里的连续命中提示。
  return notice ? (
    <span key={notice.id} className="preview-toast" role="status" data-notice-id={notice.id}>
      <DESK_MARK.check className="size-3.5" aria-hidden />
      {notice.message}
    </span>
  ) : null
}
