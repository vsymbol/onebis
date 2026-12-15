import type { ReactNode } from 'react'

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-tag border border-line bg-fill px-1 font-sans text-xs text-muted">{children}</kbd>
  )
}
