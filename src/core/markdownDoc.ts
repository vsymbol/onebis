import GithubSlugger from 'github-slugger'
import type { Heading, Nodes, Root } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { toString } from 'mdast-util-to-string'
import { gfm } from 'micromark-extension-gfm'

export function parseMarkdown(source: string): Root {
  return fromMarkdown(source, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  })
}

function walk(node: Nodes, visit: (node: Nodes) => void): void {
  visit(node)
  if (!('children' in node)) return
  for (const child of node.children) walk(child, visit)
}

function headings(tree: Root): Heading[] {
  const found: Heading[] = []
  walk(tree, (node) => {
    if (node.type === 'heading') found.push(node)
  })
  return found
}

function offsetOf(offset: number | undefined): number | null {
  return typeof offset === 'number' ? offset : null
}

export type MarkdownSection = { id: string; title: string }

/** 与 rehype-slug 相同：按文档顺序给每个标题编号，目录只列出二级标题。 */
export function markdownH2Sections(source: string): MarkdownSection[] {
  const slugger = new GithubSlugger()
  const sections: MarkdownSection[] = []
  for (const heading of headings(parseMarkdown(source))) {
    const title = toString(heading).trim()
    const id = slugger.slug(title)
    if (heading.depth === 2) sections.push({ id, title })
  }
  return sections
}

/** 取某个二级标题下的原文，到下一个一至三级标题为止，并收成一行。 */
export function markdownSectionText(source: string, heading: string): string {
  const found = headings(parseMarkdown(source)).filter((node) => node.depth <= 3)
  const index = found.findIndex((node) => node.depth === 2 && toString(node).trim() === heading)
  if (index < 0) return ''
  const start = offsetOf(found[index]?.position?.end.offset)
  if (start == null) return ''
  const end = offsetOf(found[index + 1]?.position?.start.offset) ?? source.length
  return source.slice(start, end).replace(/\s+/g, ' ').trim()
}

export function markdownH2Pages(source: string): {
  title: string
  preface: string
  sections: { title: string; body: string }[]
} {
  const tree = parseMarkdown(source)
  let title = ''
  let prefaceStart = 0
  const pages: { title: string; start: number; headingEnd: number }[] = []
  for (const node of tree.children) {
    if (node.type !== 'heading') continue
    if (node.depth === 1 && !title) {
      title = toString(node).trim()
      const end = offsetOf(node.position?.end.offset)
      if (end != null) prefaceStart = end
    }
    if (node.depth !== 2) continue
    const start = offsetOf(node.position?.start.offset)
    const headingEnd = offsetOf(node.position?.end.offset)
    if (start == null || headingEnd == null) continue
    pages.push({ title: toString(node).trim(), start, headingEnd })
  }
  const preface = source.slice(prefaceStart, pages[0]?.start ?? source.length)
  const sections = pages
    .map((page, index) => ({
      title: page.title,
      body: source.slice(page.headingEnd, pages[index + 1]?.start ?? source.length),
    }))
    .filter((section) => section.body.trim())
  return { title, preface: preface.trim() ? preface : '', sections }
}
