import type { ComponentProps } from 'react'
import type { Components, Options } from 'react-markdown'
import ReactMarkdown from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'

const remarkPlugins: NonNullable<Options['remarkPlugins']> = [remarkGfm, remarkMath]
const rehypePlugins: NonNullable<Options['rehypePlugins']> = [rehypeSlug, [rehypeKatex, { strict: 'ignore' }]]

function MarkdownLink({ href, children, ...props }: ComponentProps<'a'>) {
  if (href && /^https?:\/\//i.test(href)) {
    return (
      <a href={href} target="_blank" rel="noreferrer" {...props}>
        {children}
      </a>
    )
  }
  if (href?.startsWith('#')) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    )
  }
  return <>{children}</>
}

const components: Components = {
  a: MarkdownLink,
}

export function Markdown({ text, className = 'md-read' }: { text: string; className?: string }) {
  return (
    <div className={className}>
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  )
}
