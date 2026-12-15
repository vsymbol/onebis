const OPEN = '<think>'
const CLOSE = '</think>'

function incompletePrefix(haystack: string, needle: string): number {
  const max = Math.min(haystack.length, needle.length - 1)
  for (let i = max; i > 0; i--) {
    if (haystack.endsWith(needle.slice(0, i))) return i
  }
  return 0
}

export function chatDeltaParts(delta: unknown): { content: string; reasoning: string } {
  if (!delta || typeof delta !== 'object') return { content: '', reasoning: '' }
  const rec = delta as Record<string, unknown>
  const content = typeof rec.content === 'string' ? rec.content : ''
  const reasoning =
    (typeof rec.reasoning_content === 'string' && rec.reasoning_content) ||
    (typeof rec.reasoning === 'string' && rec.reasoning) ||
    ''
  return { content, reasoning }
}

export function createThinkSplitter() {
  let pending = ''
  let inThink = false

  function push(text: string): { content: string; reasoning: string } {
    pending += text
    let content = ''
    let reasoning = ''
    while (pending.length > 0) {
      if (inThink) {
        const end = pending.indexOf(CLOSE)
        if (end === -1) {
          const hold = incompletePrefix(pending, CLOSE)
          if (hold === pending.length) break
          reasoning += pending.slice(0, pending.length - hold)
          pending = pending.slice(pending.length - hold)
          break
        }
        reasoning += pending.slice(0, end)
        pending = pending.slice(end + CLOSE.length)
        inThink = false
        continue
      }
      const start = pending.indexOf(OPEN)
      if (start === -1) {
        const hold = incompletePrefix(pending, OPEN)
        if (hold === pending.length) break
        content += pending.slice(0, pending.length - hold)
        pending = pending.slice(pending.length - hold)
        break
      }
      content += pending.slice(0, start)
      pending = pending.slice(start + OPEN.length)
      inThink = true
    }
    return { content, reasoning }
  }

  function flush(): { content: string; reasoning: string } {
    const rest = pending
    pending = ''
    if (!rest) return { content: '', reasoning: '' }
    return inThink ? { content: '', reasoning: rest } : { content: rest, reasoning: '' }
  }

  return { push, flush }
}
