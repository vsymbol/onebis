import type { ReactNode } from 'react'

export function PageHeader({
  title,
  description,
  actions,
  tabs,
}: {
  title?: string
  description?: string
  actions?: ReactNode
  tabs?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-3 bg-surface px-6 py-5">
      {title || description || actions ? (
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            {title ? <h1 className="m-0 text-2xl font-bold text-ink">{title}</h1> : null}
            {description ? <p className="m-0 mt-1.5 max-w-prose text-base text-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {tabs}
    </header>
  )
}
