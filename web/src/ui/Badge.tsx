import type { ReactNode } from 'react'

export function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-5 items-center rounded-tag bg-fill px-1.5 text-xs font-medium text-muted">
      {children}
    </span>
  )
}
