import { forwardRef, type TextareaHTMLAttributes } from 'react'

/** 在原文里标出还没改过的模型句子。重叠时保留先出现的那一处。 */
export function markSpans(text: string, sentences: readonly string[]): { text: string; gen: boolean }[] {
  const ranges: { start: number; end: number }[] = []
  for (const raw of sentences) {
    const sentence = raw.trim()
    if (!sentence) continue
    let from = 0
    while (from < text.length) {
      const at = text.indexOf(sentence, from)
      if (at < 0) break
      ranges.push({ start: at, end: at + sentence.length })
      from = at + sentence.length
    }
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end)
  const taken: { start: number; end: number }[] = []
  for (const range of ranges) {
    if (taken.some((item) => range.start < item.end && range.end > item.start)) continue
    taken.push(range)
  }
  taken.sort((a, b) => a.start - b.start)
  const parts: { text: string; gen: boolean }[] = []
  let cursor = 0
  for (const range of taken) {
    if (range.start > cursor) parts.push({ text: text.slice(cursor, range.start), gen: false })
    parts.push({ text: text.slice(range.start, range.end), gen: true })
    cursor = range.end
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), gen: false })
  if (parts.length === 0) parts.push({ text: text || '', gen: false })
  return parts
}

type MarkedFieldProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  generated?: readonly string[]
}

/** 正文仍由 textarea 显示。后面的镜像只画未改写句子的虚线。 */
export const MarkedField = forwardRef<HTMLTextAreaElement, MarkedFieldProps>(function MarkedField(
  { generated, className, value, ...rest },
  ref,
) {
  const text = typeof value === 'string' ? value : ''
  const parts = markSpans(text, generated ?? [])
  const marked = parts.some((part) => part.gen)
  const mirrorClass = (className ?? '')
    .split(/\s+/)
    .filter((name) => name && name !== 'ship-title')
    .join(' ')
  return (
    <div className="gen-field">
      {marked ? (
        <div className={`gen-mirror ${mirrorClass}`} aria-hidden>
          {parts.map((part, index) =>
            part.gen ? (
              <mark key={index} className="gen">
                {part.text}
              </mark>
            ) : (
              <span key={index}>{part.text}</span>
            ),
          )}
          {text.endsWith('\n') ? <br /> : null}
        </div>
      ) : null}
      <textarea ref={ref} className={className} value={value} {...rest} />
    </div>
  )
})
