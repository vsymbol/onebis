import type { ReactNode } from 'react'
import { HEAD_TITLE } from '../../../src/core/preview.ts'

/** 公众号文章标题、账号元信息和正文的共用结构。 */
export function PreviewArticle({
  title,
  meta,
  bodyHtml,
  sourceUrl,
  sourceLabel,
}: {
  title: string
  meta?: ReactNode
  bodyHtml: string
  sourceUrl?: string
  sourceLabel?: string
}) {
  return (
    <article className="phone preview-article">
      <h1 className="phone-title" data-preview={HEAD_TITLE}>
        {title}
      </h1>
      {meta ? <p className="phone-meta">{meta}</p> : null}
      <div className="phone-body" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
      {sourceUrl ? <a className="phone-source-link" href={sourceUrl} target="_blank" rel="noreferrer" data-preview="head.sourceUrl">{sourceLabel ?? sourceUrl}</a> : null}
    </article>
  )
}
