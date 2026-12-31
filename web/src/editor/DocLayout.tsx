import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PageHeader } from '../components/PageHeader.tsx'
import { DocOutline } from '../desk/DocOutline.tsx'
import { scrollTargetToStart } from '../lib/anchorScroll.ts'
import { useCopy } from '../lib/locale.tsx'
import { Button } from '../ui/Button'
import { cn } from '../ui/cn'

export type DocSection = {
  id: string
  title: string
}

export function DocLayout({
  title,
  description,
  sections,
  index,
  onIndex,
  scrollSpy = false,
  children,
}: {
  title: string
  description?: string
  sections: readonly DocSection[]
  index: number
  onIndex: (index: number) => void
  scrollSpy?: boolean
  children: ReactNode
}) {
  const current = Math.min(Math.max(index, 0), Math.max(sections.length - 1, 0))
  const prev = sections[current - 1]
  const next = sections[current + 1]
  const articleRef = useRef<HTMLElement>(null)
  const [spyIndex, setSpyIndex] = useState(current)
  const active = scrollSpy ? spyIndex : current

  useEffect(() => {
    if (!scrollSpy || sections.length === 0) return
    const root = articleRef.current
    if (!root) return
    const headings = sections
      .map((section) => root.querySelector<HTMLElement>(`#${CSS.escape(section.id)}`))
      .filter((el): el is HTMLElement => Boolean(el))
    if (headings.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible.length === 0) return
        const id = visible[0].target.id
        const i = sections.findIndex((section) => section.id === id)
        if (i >= 0) setSpyIndex(i)
      },
      { root, rootMargin: '-20% 0px -70% 0px', threshold: 0 },
    )
    for (const heading of headings) observer.observe(heading)
    return () => observer.disconnect()
  }, [scrollSpy, sections, children])

  useEffect(() => {
    if (scrollSpy) setSpyIndex(current)
  }, [scrollSpy, current])

  function jumpTo(i: number) {
    onIndex(i)
    if (!scrollSpy) return
    const root = articleRef.current
    const section = sections[i]
    if (!root || !section) return
    const target = root.querySelector<HTMLElement>(`#${CSS.escape(section.id)}`)
    if (target) scrollTargetToStart(root, target, 'auto')
    setSpyIndex(i)
  }

  const copy = useCopy()

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label={copy.toc} className="flex min-h-0 flex-col gap-0.5 bg-grouped p-3">
        <p className="eyebrow m-0 shrink-0 px-2 pb-1.5 pt-1">
          {copy.toc}
        </p>
        <div className="toc-scroll scroll-fade-y min-h-0 flex-1 overflow-auto">
          <DocOutline
            label={copy.toc}
            sections={sections.map((section) => ({ anchor: section.id, title: section.title }))}
            current={sections[active]?.id ?? ''}
            onPick={(anchor) => {
              const i = sections.findIndex((section) => section.id === anchor)
              if (i >= 0) jumpTo(i)
            }}
          />
        </div>
      </nav>
      <div className={cn('min-w-0', scrollSpy ? 'flex min-h-0 flex-col overflow-hidden' : 'overflow-auto')}>
        <PageHeader title={title} description={description} />
        <article
          ref={articleRef}
          className={cn(
            'mx-auto w-full max-w-[72em] px-6 py-6',
            scrollSpy ? 'min-h-0 flex-1 overflow-auto' : '',
          )}
        >
          {children}
          {scrollSpy ? null : (
            <div className="mt-8 flex flex-wrap justify-between gap-3">
              {prev ? (
                <Button variant="secondary" size="sm" onClick={() => onIndex(current - 1)}>
                  {copy.prevSection(prev.title)}
                </Button>
              ) : (
                <span />
              )}
              {next ? (
                <Button variant="secondary" size="sm" onClick={() => onIndex(current + 1)}>
                  {copy.nextSection(next.title)}
                </Button>
              ) : null}
            </div>
          )}
        </article>
      </div>
    </div>
  )
}
