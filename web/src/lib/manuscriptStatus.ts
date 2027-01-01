/** 默读按每分钟 300 字估算，和正文字数的口径相同。 */
const READ_CHARS_PER_MINUTE = 300

/** 还没有字时不估算。有字时最短记 1 分钟。 */
export function readingMinutes(chars: number): number | null {
  if (chars <= 0) return null
  return Math.max(1, Math.round(chars / READ_CHARS_PER_MINUTE))
}
