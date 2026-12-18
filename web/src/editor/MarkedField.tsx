import {
  forwardRef,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CompositionEvent,
  type InputEvent,
  type TextareaHTMLAttributes,
} from 'react'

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

type MarkedFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'defaultValue'> & {
  value: string
  generated?: readonly string[]
}

function writeFieldValue(field: HTMLTextAreaElement, text: string) {
  if (field.value === text) return
  const active = document.activeElement === field
  const start = field.selectionStart
  const end = field.selectionEnd
  field.value = text
  // 程序回写（撤销、远端归一化、拒收非法输入）尽量保住光标位置，避免整段正文重排后跳到末尾。
  if (active && start != null && end != null) {
    field.setSelectionRange(Math.min(start, text.length), Math.min(end, text.length))
  }
}

/**
 * 正文仍由 textarea 显示。后面的镜像只画未改写句子的虚线。
 *
 * React 19 的受控 textarea 每次值变化都会同步重写 defaultValue（等于重建整段文本节点），
 * 长正文每键都会触发一次全量文本重排。这里改用 defaultValue 仅做首帧挂载，DOM 值由
 * 布局副作用和输入后的校验维护；父组件拒收或归一化输入时仍会在绘制前写回受控值。
 */
export const MarkedField = forwardRef<HTMLTextAreaElement, MarkedFieldProps>(function MarkedField(
  { generated, className, value, onChange, onInput, onCompositionStart, onCompositionEnd, ...rest },
  forwardedRef,
) {
  const text = value
  const textRef = useRef(text)
  textRef.current = text
  const initialText = useRef(text).current
  const innerRef = useRef<HTMLTextAreaElement | null>(null)
  const composingRef = useRef(false)
  const [checkTick, setCheckTick] = useState(0)
  const setRef = useCallback((node: HTMLTextAreaElement | null) => {
    innerRef.current = node
    if (typeof forwardedRef === 'function') forwardedRef(node)
    else if (forwardedRef) forwardedRef.current = node
  }, [forwardedRef])
  useLayoutEffect(() => {
    const field = innerRef.current
    if (field && !composingRef.current) writeFieldValue(field, textRef.current)
  }, [text, checkTick])
  const handleInput = useCallback((event: InputEvent<HTMLTextAreaElement>) => {
    onInput?.(event)
    if (!composingRef.current) setCheckTick((tick) => tick + 1)
  }, [onInput])
  const handleCompositionStart = useCallback((event: CompositionEvent<HTMLTextAreaElement>) => {
    composingRef.current = true
    onCompositionStart?.(event)
  }, [onCompositionStart])
  const handleCompositionEnd = useCallback((event: CompositionEvent<HTMLTextAreaElement>) => {
    composingRef.current = false
    onCompositionEnd?.(event)
    setCheckTick((tick) => tick + 1)
  }, [onCompositionEnd])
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
      <textarea
        ref={setRef}
        className={className}
        defaultValue={initialText}
        onChange={onChange}
        onInput={handleInput}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        {...rest}
      />
    </div>
  )
})
