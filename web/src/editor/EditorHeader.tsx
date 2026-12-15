import type { ReactNode, Ref } from 'react'

export function EditorHeader({
  headRef,
  folded = false,
  lead,
  center,
  actions,
}: {
  headRef?: Ref<HTMLDivElement>
  folded?: boolean
  lead?: ReactNode
  center?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div ref={headRef} className={`ship-head ship-head-split${folded ? ' is-folded' : ''}`}>
      <div className="ship-head-lead">{lead}</div>
      {center ? <div className="ship-head-center">{center}</div> : null}
      <div className="ship-head-actions">{actions}</div>
    </div>
  )
}
