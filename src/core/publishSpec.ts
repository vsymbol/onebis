/**
 * 发布必需内容从平台内容清单派生。
 * 只列平台发布真正缺不了的内容，长度、风格和平台侧的分类、节点不在这里重复拦。
 */
import { PLATFORM_CONTENT, platformContent, type PublishRequirement } from './platformContent.ts'

export type PublishChannel = keyof typeof PLATFORM_CONTENT
export type PublishContentItem = PublishRequirement

export function publishContent(channel: string): readonly PublishContentItem[] | undefined {
  return platformContent(channel)?.required
}

function requiresExport(channel: string, field: string): boolean {
  return (publishContent(channel) as readonly string[] | undefined)?.includes(field) ?? false
}

/** FieldSpec 的 requiredFor、readiness 和导出检查共用这一结果。 */
export function exportRequired(channel: string, field: string): 'export'[] | undefined {
  const requiredField = channel === 'jike' && field === 'segments' ? 'body' : field
  return requiresExport(channel, requiredField) ? ['export'] : undefined
}
