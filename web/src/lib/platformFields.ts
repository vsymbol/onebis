import { platformContent, type PublishField } from '../../../src/core/platformContent.ts'
import { useCopy } from './locale.tsx'

export type FieldLabel = 'title' | 'question' | 'internalTitle' | 'node' | 'category' | 'tags' | 'summary' | 'cover' | 'declaration' | 'websiteUrl' | 'sourceUrl' | 'price' | 'location'

export type PlatformFieldView = {
  key: PublishField
  label: FieldLabel
  placeholder: string
  multiline?: boolean
  options?: readonly { value: string; label: string }[]
}

const QUESTION_PLATFORMS = new Set(['zhihu'])

type FieldGroup = 'cover' | 'summary' | 'settings'

/** 封面放在标题后、正文前；摘要留在正文后；其余设置字段保持平台内容定义里的相对顺序。 */
function fieldGroup(view: PlatformFieldView): FieldGroup {
  if (view.key === 'coverFile') return 'cover'
  if (view.key === 'summary') return 'summary'
  return 'settings'
}

function groupedPlatformFields(fields: readonly PlatformFieldView[]): {
  cover: PlatformFieldView[]
  summary: PlatformFieldView[]
  settings: PlatformFieldView[]
} {
  return {
    cover: fields.filter((field) => fieldGroup(field) === 'cover'),
    summary: fields.filter((field) => fieldGroup(field) === 'summary'),
    settings: fields.filter((field) => fieldGroup(field) === 'settings'),
  }
}

/** 去掉管理标题后的平台字段分组，块稿编辑区与目录共用同一份划分。 */
export function groupedPlatformMetaFields(line: string, copy: ReturnType<typeof useCopy>) {
  return groupedPlatformFields(platformFields(line, copy).filter((field) => field.key !== 'title'))
}

export function titleLabel(line: string): FieldLabel {
  if (QUESTION_PLATFORMS.has(line)) return 'question'
  if (platformContent(line)?.titleRole === 'internal') return 'internalTitle'
  return 'title'
}

function platformFields(line: string, copy: ReturnType<typeof useCopy>): PlatformFieldView[] {
  const profile = platformContent(line)
  if (!profile) return []
  return profile.fields.flatMap((key): PlatformFieldView[] => {
    if (key === 'title') return [{ key, label: titleLabel(line), placeholder: '' }]
    if (!['node', 'category', 'tags', 'summary', 'coverFile', 'declaration', 'websiteUrl', 'sourceUrl', 'price'].includes(key)) return []
    const labels: Partial<Record<PublishField, FieldLabel>> = {
      node: 'node',
      category: 'category',
      tags: 'tags',
      summary: 'summary',
      coverFile: 'cover',
      declaration: 'declaration',
      websiteUrl: 'websiteUrl',
      sourceUrl: 'sourceUrl',
      price: 'price',
    }
    const label = labels[key]
    if (!label) return []
    return [{
      key,
      label,
      placeholder: copy.platformField.placeholder[key as keyof typeof copy.platformField.placeholder] ?? '',
      multiline: key === 'summary',
      options: key === 'declaration' ? copy.platformField.declaration : undefined,
    }]
  })
}
