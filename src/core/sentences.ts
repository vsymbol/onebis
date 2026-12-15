export type Sentence = { at: number; text: string }

const sentenceSegmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' })

/** 按系统句子边界切分，保留标点、换行与原文中的码点位置。 */
export function sentences(text: string): Sentence[] {
  let at = 0
  return Array.from(sentenceSegmenter.segment(text), ({ segment }) => {
    const sentence = { at, text: segment }
    at += [...segment].length
    return sentence
  })
}

/** 采纳和生成标记用的句子。去掉首尾空白，空句和重复句不保留。 */
export function sentencePieces(text: string): string[] {
  const seen = new Set<string>()
  const pieces: string[] = []
  for (const { text: segment } of sentences(text)) {
    const sentence = segment.trim()
    if (!sentence || seen.has(sentence)) continue
    seen.add(sentence)
    pieces.push(sentence)
  }
  return pieces
}
