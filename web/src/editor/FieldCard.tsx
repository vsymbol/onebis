import type { ReactNode } from 'react'
import { displayKind } from '../lib/labels.ts'
import { useLocale } from '../lib/locale.tsx'

export function FieldCard({
  fieldLabel,
  prefix,
  extra,
  tools,
  issue,
  onIssueJump,
  cardChrome,
  cardMoves,
  children,
}: {
  /** 写在格子里面的列名，不进左页边。 */
  fieldLabel?: string
  prefix?: ReactNode
  extra?: ReactNode
  tools?: ReactNode
  issue?: string
  onIssueJump?: () => void
  /** 卡片标题行：拖拽、字形和排版名。只有这一格把工具放进卡片工具条。 */
  cardChrome?: ReactNode
  /** 锁和复制，跟在字段工具后面。 */
  cardMoves?: ReactNode
  children: ReactNode
}) {
  const { locale } = useLocale()
  const fieldLabelText = fieldLabel ? displayKind(fieldLabel, locale) : fieldLabel
  const hoverTools = tools ? <span className="body-tools">{tools}</span> : null
  const headExtra = extra ? <div className="body-op">{extra}</div> : null
  const cluster =
    cardChrome && (cardMoves || hoverTools) ? (
      <div className="body-op body-card-actions dock-actions">
        {hoverTools}
        {cardMoves}
      </div>
    ) : null
  const blockBar = !cardChrome && hoverTools ? <div className="body-op body-card-actions dock-actions">{hoverTools}</div> : null
  return (
    <>
      {cardChrome ? (
        <div className="body-card-toolbar">
          {cardChrome}
          {cluster}
        </div>
      ) : null}
      <div className="body-block">
        {blockBar}
        {headExtra ? (
          <div className="body-block-head">
            {headExtra}
          </div>
        ) : null}
        <div className="body-field">
          {fieldLabelText ? <p className="body-col">{fieldLabelText}</p> : null}
          <div className="body-field-main">
            {prefix}
            <div className="body-field-slot">{children}</div>
          </div>
        </div>
        {issue ? (
          onIssueJump ? (
            <button type="button" className="body-issue" onClick={onIssueJump}>
              {issue}
            </button>
          ) : (
            <p className="body-issue">{issue}</p>
          )
        ) : null}
      </div>
    </>
  )
}
