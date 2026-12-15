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

export function titleLabel(line: string): FieldLabel {
  if (QUESTION_PLATFORMS.has(line)) return 'question'
  if (platformContent(line)?.titleRole === 'internal') return 'internalTitle'
  return 'title'
}

export function platformFields(line: string, copy: ReturnType<typeof useCopy>): PlatformFieldView[] {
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
