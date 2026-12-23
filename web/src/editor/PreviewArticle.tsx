import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { HEAD_TITLE, PREVIEW_ROLE } from '../../../src/core/preview.ts'

export type PreviewBodyBlock = { key: string; html: string }

type BlockNodes = { html: string; nodes: Node[] }

const renderedBlocks = new WeakMap<HTMLElement, Map<string, BlockNodes>>()

function nodesFromHtml(html: string): Node[] {
  const template = document.createElement('template')
  template.innerHTML = html
  return Array.from(template.content.childNodes)
}

/**
 * 按块键控地把正文 HTML 落到已有 DOM：同一块对象且 HTML 未变时复用原节点，
 * 只解析和替换发生变化的块。段内换行导致顶层节点增减、块重排时也保留其余块的节点。
 */
export function patchPreviewBody(root: HTMLElement, blocks: readonly PreviewBodyBlock[]): void {
  const previous = renderedBlocks.get(root) ?? new Map<string, BlockNodes>()
  const next = new Map<string, BlockNodes>()
  const wanted: Node[] = []
  for (const block of blocks) {
    const old = previous.get(block.key)
    const reusable = old && old.html === block.html && old.nodes.every((node) => node.parentNode === root)
    const entry = reusable ? old : { html: block.html, nodes: nodesFromHtml(block.html) }
    next.set(block.key, entry)
    wanted.push(...entry.nodes)
  }
  const keep = new Set(wanted)
  for (const child of Array.from(root.childNodes)) {
    if (!keep.has(child)) root.removeChild(child)
  }
  for (let index = 0; index < wanted.length; index += 1) {
    const current = root.childNodes[index]
    if (current !== wanted[index]) root.insertBefore(wanted[index], current ?? null)
  }
  renderedBlocks.set(root, next)
}

function PreviewBody({ blocks }: { blocks: readonly PreviewBodyBlock[] }) {
  const rootRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = rootRef.current
    if (root) patchPreviewBody(root, blocks)
  }, [blocks])
  return <div ref={rootRef} className="phone-body" />
}

/** 公众号文章标题、账号元信息和正文的共用结构。 */
export function PreviewArticle({
  title,
  cover,
  meta,
  bodyBlocks,
  sourceUrl,
  sourceLabel,
}: {
  title: string
  cover?: ReactNode
  meta?: ReactNode
  bodyBlocks: readonly PreviewBodyBlock[]
  sourceUrl?: string
  sourceLabel?: string
}) {
  return (
    <article className="phone preview-article">
      {cover}
      <h1 className="phone-title" data-preview={HEAD_TITLE} data-preview-role={PREVIEW_ROLE.title}>
        {title}
      </h1>
      {meta ? <p className="phone-meta">{meta}</p> : null}
      <PreviewBody blocks={bodyBlocks} />
      {sourceUrl ? <a className="phone-source-link" href={sourceUrl} target="_blank" rel="noreferrer" data-preview="head.sourceUrl">{sourceLabel ?? sourceUrl}</a> : null}
    </article>
  )
}
