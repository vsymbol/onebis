/** 再往下加，梯形会挤成一长条，读起来也不再是金字塔。 */
export const PYRAMID_LAYER_MAX = 10
export const PYRAMID_NAME_MAX = 24
export const PYRAMID_JOB_MAX = 120
export const PYRAMID_OPEN_MAX = 80

export type PyramidLayer = {
  name: string
  job?: string
  href?: string
  open?: string
}

export type PyramidLayerError =
  | 'pyramidShape'
  | 'pyramidTooMany'
  | 'pyramidName'
  | 'pyramidJob'
  | 'pyramidOpen'
  | 'pyramidHref'

const HREF = /^\/[A-Za-z0-9/?=&._~%-]*$/

function line(value: string, max: number): { ok: true; text: string } | { ok: false } {
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length > max) return { ok: false }
  return { ok: true, text }
}

/** 站内路径才保留。读文件时丢弃不合法的链接；写入时由 normalize 拒绝。 */
export function pyramidHref(value: string): string | null {
  const href = value.trim()
  if (!href || href.length > 200 || !HREF.test(href)) return null
  return href
}

export function normalizePyramidLayers(
  value: unknown,
): { ok: true; layers: PyramidLayer[] } | { ok: false; error: PyramidLayerError } {
  if (!Array.isArray(value)) return { ok: false, error: 'pyramidShape' }
  if (value.length > PYRAMID_LAYER_MAX) return { ok: false, error: 'pyramidTooMany' }
  const layers: PyramidLayer[] = []
  for (const row of value) {
    if (typeof row !== 'object' || row == null || Array.isArray(row)) return { ok: false, error: 'pyramidShape' }
    const item = row as Record<string, unknown>
    if (typeof item.name !== 'string') return { ok: false, error: 'pyramidShape' }
    const name = line(item.name, PYRAMID_NAME_MAX)
    if (!name.ok || !name.text) return { ok: false, error: 'pyramidName' }
    const layer: PyramidLayer = { name: name.text }
    if (item.job != null && item.job !== '') {
      if (typeof item.job !== 'string') return { ok: false, error: 'pyramidShape' }
      const job = line(item.job, PYRAMID_JOB_MAX)
      if (!job.ok) return { ok: false, error: 'pyramidJob' }
      if (job.text) layer.job = job.text
    }
    if (item.href != null && item.href !== '') {
      if (typeof item.href !== 'string') return { ok: false, error: 'pyramidShape' }
      const href = pyramidHref(item.href)
      if (!href) return { ok: false, error: 'pyramidHref' }
      layer.href = href
    }
    if (item.open != null && item.open !== '') {
      if (typeof item.open !== 'string') return { ok: false, error: 'pyramidShape' }
      const open = line(item.open, PYRAMID_OPEN_MAX)
      if (!open.ok) return { ok: false, error: 'pyramidOpen' }
      if (open.text) layer.open = open.text
    }
    layers.push(layer)
  }
  return { ok: true, layers }
}

export function nextPyramidLayerName(layers: readonly { name: string }[], base: string): string {
  if (!layers.some((row) => row.name === base)) return base
  let n = 2
  while (layers.some((row) => row.name === `${base} ${n}`)) n += 1
  return `${base} ${n}`
}

/** 最底层占满宽度，最顶层收到这个比例，再往上收文字就排不开。 */
const PYRAMID_BASE = 0.52
const PYRAMID_TIP = 0.36

function percent(points: number): string {
  return `${Math.round(points * 1000) / 1000}%`
}

/**
 * 整座金字塔共用一条斜边。下一层的上边等于上一层的下边。
 * 层数很少时顶层不再收成尖，留出能排下名称的平顶。
 */
export function pyramidLayerShape(index: number, count: number): { width: string; inset: string } {
  if (count <= 1) return { width: '100%', inset: '0%' }
  const step = (1 - PYRAMID_BASE) / (count - 1)
  const bottom = PYRAMID_BASE + index * step
  const top = index === 0 ? Math.max(PYRAMID_TIP, bottom - step) : bottom - step
  const inset = ((1 - top / bottom) / 2) * 100
  return { width: percent(bottom * 100), inset: percent(inset) }
}
