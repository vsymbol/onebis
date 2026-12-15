export type StudioLocale = 'zh' | 'en'

/** 请求没有声明语言时保持中文，与现有调用方一致。声明了语言则与界面同一规则：含 zh 用中文，其余用英文。 */
export function localeFromAcceptLanguage(header: string | undefined): StudioLocale {
  if (!header?.trim()) return 'zh'
  const tags = header.split(',').map((part) => part.split(';')[0]?.trim() ?? '').filter(Boolean)
  for (const tag of tags) {
    if (tag.toLowerCase().split(/[-_]/)[0] === 'zh') return 'zh'
  }
  return 'en'
}
