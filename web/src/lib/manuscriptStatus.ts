/** 默读按每分钟 300 字估算，和正文字数的口径相同。 */
const READ_CHARS_PER_MINUTE = 300

/** 短视频口播按每秒 4 个字估算。已有成片时长时不用这档。 */
const SPEAK_CHARS_PER_SECOND = 4

/** 还没有字时不估算。有字时最短记 1 分钟。 */
export function readingMinutes(chars: number): number | null {
  if (chars <= 0) return null
  return Math.max(1, Math.round(chars / READ_CHARS_PER_MINUTE))
}

/** 口播字数：分镜口播优先；口播都空着时改用脚本。空白不算进语速。 */
export function voiceoverChars(script: string, voiceovers: readonly string[]): number {
  const spoken = voiceovers.reduce((sum, line) => sum + [...line.replace(/\s/g, '')].length, 0)
  if (spoken > 0) return spoken
  return [...script.replace(/\s/g, '')].length
}

/** 有字时最短记 1 秒。 */
export function spokenSeconds(chars: number): number | null {
  if (chars <= 0) return null
  return Math.max(1, Math.round(chars / SPEAK_CHARS_PER_SECOND))
}

/** 成片时长四舍五入到秒。0 和无效值视为还没登记。 */
export function measuredSeconds(durationSec: number | null): number | null {
  if (durationSec == null || !Number.isFinite(durationSec)) return null
  const whole = Math.round(durationSec)
  return whole > 0 ? whole : null
}
