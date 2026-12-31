import { Field } from '@base-ui/react/field'
import type { ReactNode } from 'react'
import { cn } from '../ui/cn'
import { useCopy } from '../lib/locale.tsx'

/** 发布信息收进一张白卡；分组标题写在编辑区左侧块名槽，只有一项也共用这张卡。 */
export function PublishInfoGroup({
  id,
  title,
  aside,
  className,
  children,
}: {
  id: string
  title?: ReactNode
  aside?: ReactNode
  className?: string
  children: ReactNode
}) {
  const copy = useCopy()
  return (
    <section className={cn('publish-info', className)} aria-labelledby={id}>
      <h2 className="publish-info-title" id={id}>{title ?? copy.platformField.infoGroup}</h2>
      {aside ? <div className="publish-info-aside">{aside}</div> : null}
      <div className="publish-info-card">{children}</div>
    </section>
  )
}

/** 发布信息行：左标签、右控件，所有平台共用。 */
export function PublishInfoRow({
  label,
  htmlFor,
  className,
  controlClassName,
  children,
}: {
  label: ReactNode
  /** 省略时渲染成普通分组行，不再给内部多个控件套同一标签。 */
  htmlFor?: string
  className?: string
  controlClassName?: string
  children: ReactNode
}) {
  if (!htmlFor) {
    return (
      <div className={cn('publish-info-row', className)}>
        <span className="publish-info-row-label">{label}</span>
        <div className={cn('publish-info-row-control', controlClassName)}>{children}</div>
      </div>
    )
  }
  return (
    <Field.Root className={cn('publish-info-row', className)}>
      <Field.Label className="publish-info-row-label" htmlFor={htmlFor}>{label}</Field.Label>
      <div className={cn('publish-info-row-control', controlClassName)}>{children}</div>
    </Field.Root>
  )
}
