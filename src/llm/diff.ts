import { sentences } from '../core/sentences.ts'

export type DiffHunk = { at: number; del: string; ins: string }
export type DiffSpan = { text: string; changed: boolean }

const LCS_CAP = 3000
const WORD_LCS_CAP = 400
const wordSegmenter = new Intl.Segmenter(undefined, { granularity: 'word' })

export { sentencePieces } from '../core/sentences.ts'

/**
 * 句段级 unified diff：连续改动的句子归为一块，未改动句子是分块边界。
 * 每块都保留完整原文与完整改写，部分采纳时按原文位置写回。
 */
export function diffHunks(before: string, after: string): DiffHunk[] {
  if (before === after) return []
  const a = sentences(before)
  const b = sentences(after)
  if (!a.length || !b.length || a.length > LCS_CAP || b.length > LCS_CAP) {
    return [{ at: 0, del: before, ins: after }]
  }

  const width = b.length + 1
  const table = new Int32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        a[i].text === b[j].text
          ? table[(i + 1) * width + (j + 1)] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + (j + 1)])
    }
  }

  const hunks: DiffHunk[] = []
  let pending: DiffHunk | null = null
  let i = 0
  let j = 0

  function begin(at: number): DiffHunk {
    if (!pending) {
      pending = { at, del: '', ins: '' }
      hunks.push(pending)
    }
    return pending
  }

  while (i < a.length && j < b.length) {
    if (a[i].text === b[j].text) {
      pending = null
      i += 1
      j += 1
    } else if (table[(i + 1) * width + j] >= table[i * width + (j + 1)]) {
      const hunk = begin(a[i].at)
      hunk.del += a[i].text
      i += 1
    } else {
      const hunk = begin(a[i].at)
      hunk.ins += b[j].text
      j += 1
    }
  }
  while (i < a.length) {
    const hunk = begin(a[i].at)
    hunk.del += a[i].text
    i += 1
  }
  while (j < b.length) {
    const hunk = begin(i < a.length ? a[i].at : [...before].length)
    hunk.ins += b[j].text
    j += 1
  }
  return hunks
}

/** 按勾选把改动块合回原文：未勾选的改动保持原文不动。 */
export function applyHunks(before: string, hunks: DiffHunk[], picked: boolean[]): string {
  const src = [...before]
  let out = ''
  let from = 0
  hunks.forEach((hunk, index) => {
    out += src.slice(from, hunk.at).join('')
    out += picked[index] ? hunk.ins : hunk.del
    from = hunk.at + [...hunk.del].length
  })
  out += src.slice(from).join('')
  return out
}

function trimOuterBlankLines(text: string): string {
  return text.replace(/^\n+|\n+$/g, '')
}

function appendSpan(spans: DiffSpan[], text: string, changed: boolean): void {
  if (!text) return
  const last = spans[spans.length - 1]
  if (last && last.changed === changed) {
    last.text += text
    return
  }
  spans.push({ text, changed })
}

function bridgeSpaces(spans: DiffSpan[]): DiffSpan[] {
  const out: DiffSpan[] = []
  for (let i = 0; i < spans.length; i += 1) {
    const cur = spans[i]
    const prev = out[out.length - 1]
    const next = spans[i + 1]
    if (!cur.changed && /^[ \t]+$/.test(cur.text) && prev?.changed && next?.changed) {
      appendSpan(out, cur.text, true)
    } else {
      appendSpan(out, cur.text, cur.changed)
    }
  }
  return out
}

/**
 * 句段内的词级对齐：同一改动块既有删除又有新增时，标出真正改动的词段。
 * 纯删、纯增或整段重写（共同字符不足四分之一）时退回整段展示，避免零散碎块。
 */
export function inlineDiffPair(
  rawDel: string,
  rawIns: string,
): { del: DiffSpan[]; ins: DiffSpan[] } {
  const del = trimOuterBlankLines(rawDel)
  const ins = trimOuterBlankLines(rawIns)
  if (!del || !ins) {
    return {
      del: del ? [{ text: del, changed: false }] : [],
      ins: ins ? [{ text: ins, changed: false }] : [],
    }
  }

  const a = Array.from(wordSegmenter.segment(del), ({ segment }) => segment)
  const b = Array.from(wordSegmenter.segment(ins), ({ segment }) => segment)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1
    endB -= 1
  }

  const prefixText = a.slice(0, start).join('')
  const suffixText = a.slice(endA).join('')
  const midA = a.slice(start, endA)
  const midB = b.slice(start, endB)
  const longest = Math.max([...del].length, [...ins].length)

  if (midA.length > WORD_LCS_CAP || midB.length > WORD_LCS_CAP) {
    const shared = [...prefixText].length + [...suffixText].length
    if (longest === 0 || shared / longest < 0.25) {
      return {
        del: [{ text: del, changed: false }],
        ins: [{ text: ins, changed: false }],
      }
    }
    const delSpans: DiffSpan[] = []
    const insSpans: DiffSpan[] = []
    appendSpan(delSpans, prefixText, false)
    appendSpan(delSpans, midA.join(''), true)
    appendSpan(delSpans, suffixText, false)
    appendSpan(insSpans, prefixText, false)
    appendSpan(insSpans, midB.join(''), true)
    appendSpan(insSpans, suffixText, false)
    return { del: delSpans, ins: insSpans }
  }

  const width = midB.length + 1
  const table = new Int32Array((midA.length + 1) * width)
  for (let i = midA.length - 1; i >= 0; i -= 1) {
    for (let j = midB.length - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        midA[i] === midB[j]
          ? table[(i + 1) * width + (j + 1)] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + (j + 1)])
    }
  }

  const delSpans: DiffSpan[] = []
  const insSpans: DiffSpan[] = []
  appendSpan(delSpans, prefixText, false)
  appendSpan(insSpans, prefixText, false)

  let sharedLen = [...prefixText].length + [...suffixText].length
  let i = 0
  let j = 0
  while (i < midA.length && j < midB.length) {
    if (midA[i] === midB[j]) {
      sharedLen += [...midA[i]].length
      appendSpan(delSpans, midA[i], false)
      appendSpan(insSpans, midB[j], false)
      i += 1
      j += 1
    } else if (table[(i + 1) * width + j] >= table[i * width + (j + 1)]) {
      appendSpan(delSpans, midA[i], true)
      i += 1
    } else {
      appendSpan(insSpans, midB[j], true)
      j += 1
    }
  }
  while (i < midA.length) {
    appendSpan(delSpans, midA[i], true)
    i += 1
  }
  while (j < midB.length) {
    appendSpan(insSpans, midB[j], true)
    j += 1
  }

  appendSpan(delSpans, suffixText, false)
  appendSpan(insSpans, suffixText, false)

  if (longest === 0 || sharedLen / longest < 0.25) {
    return {
      del: [{ text: del, changed: false }],
      ins: [{ text: ins, changed: false }],
    }
  }

  return { del: bridgeSpaces(delSpans), ins: bridgeSpaces(insSpans) }
}
