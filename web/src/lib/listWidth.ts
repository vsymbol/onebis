export const LIST_WIDTH_KEY = 'studio-list-width'
export const LIST_WIDTH_MIN = 200
export const LIST_WIDTH_MAX = 400
export const LIST_WIDTH_DEFAULT = 280

export function clampListWidth(n: number): number {
  return Math.min(LIST_WIDTH_MAX, Math.max(LIST_WIDTH_MIN, Math.round(n)))
}

export function parseListWidth(raw: string | null): number {
  if (raw == null) return LIST_WIDTH_DEFAULT
  const n = Number(raw)
  return Number.isFinite(n) ? clampListWidth(n) : LIST_WIDTH_DEFAULT
}

function readListWidth(): number {
  if (typeof localStorage === 'undefined') return LIST_WIDTH_DEFAULT
  return parseListWidth(localStorage.getItem(LIST_WIDTH_KEY))
}

function setListWidthCss(width: number): void {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty('--spacing-list', `${width}px`)
}

function writeListWidth(n: number): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(LIST_WIDTH_KEY, String(clampListWidth(n)))
}

export function applyListWidth(n: number): number {
  const width = clampListWidth(n)
  setListWidthCss(width)
  return width
}

/** 拖拽期间只写 CSS 变量，pointerup 才落 localStorage。 */
export function persistListWidth(n: number): void {
  writeListWidth(n)
}

export function restoreListWidth(): number {
  const width = readListWidth()
  setListWidthCss(width)
  return width
}

export const PREVIEW_WIDTH_KEY = 'studio-preview-width'
const PREVIEW_WIDTH_MIN = 280
const PREVIEW_WIDTH_MAX = 560

function clampPreviewWidth(n: number): number {
  return Math.min(PREVIEW_WIDTH_MAX, Math.max(PREVIEW_WIDTH_MIN, Math.round(n)))
}

export function applyPreviewWidth(n: number): number {
  const width = clampPreviewWidth(n)
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--spacing-preview', `${width}px`)
  }
  return width
}

export function persistPreviewWidth(n: number): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(PREVIEW_WIDTH_KEY, String(clampPreviewWidth(n)))
}

export function restorePreviewWidth(): void {
  if (typeof localStorage === 'undefined' || typeof document === 'undefined') return
  const raw = localStorage.getItem(PREVIEW_WIDTH_KEY)
  if (raw == null) return
  const n = Number(raw)
  if (!Number.isFinite(n)) return
  document.documentElement.style.setProperty('--spacing-preview', `${clampPreviewWidth(n)}px`)
}
