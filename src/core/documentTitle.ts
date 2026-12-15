import type { StudioLocale } from '../locale.ts'

/**
 * 新建稿件的默认标题。
 * 与 macOS Tahoe 的 Finder，以及现行 Apple 人机界面指南里的新文档一致：
 * 第一篇用基础名，不带数字；基础名已被占用时用「基础名 2」「基础名 3」。
 * 数字前有一个空格，不用括号，也不从 1 起编。
 * 只和这份稿单里现有的标题比较。基础名空出来之后，下一篇继续用基础名。
 */
export function nextDocumentTitle(existing: Iterable<string>, base: string): string {
  const taken = new Set<string>()
  for (const title of existing) {
    const trimmed = title.trim()
    if (trimmed) taken.add(trimmed)
  }
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base} ${n}`)) n += 1
  return `${base} ${n}`
}

/** 中文界面用「未命名」，英文界面用现行指南里的 “Untitled”。 */
export function untitledDocumentTitle(locale: StudioLocale): string {
  return locale === 'en' ? 'Untitled' : '未命名'
}
