import type { ReactNode } from 'react'

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty-state rounded-xl border border-dashed border-line-strong bg-fill px-6 py-12 text-center">
      <p className="m-0 text-lg font-medium text-ink">{title}</p>
      {children ? <div className="mx-auto mt-2 max-w-prose text-sm text-muted">{children}</div> : null}
    </div>
  )
}
