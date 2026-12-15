import { isImageAssetFileName } from './assetNames.ts'
import { parseTopics, parseTopicDraft } from './xhsTopics.ts'

export type PostSegment =
  | { type: 'text'; text: string }
  | { type: 'image'; file: string }
  | { type: 'topic'; topic: string }

export function parsePostSegments(value: unknown, sourcePath: string): PostSegment[] {
  if (!Array.isArray(value)) throw new Error(`${sourcePath} segments 须是数组`)
  return value.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`${sourcePath} segments[${index}] 不合法`)
    }
    const segment = entry as Record<string, unknown>
    if (segment.type === 'text') {
      if (typeof segment.text !== 'string') throw new Error(`${sourcePath} segments[${index}].text 须是字符串`)
      return { type: 'text', text: segment.text }
    }
    if (segment.type === 'image') {
      if (typeof segment.file !== 'string' || !isImageAssetFileName(segment.file)) {
        throw new Error(`${sourcePath} segments[${index}].file 须是当前稿件 assets 中的图片文件名`)
      }
      return { type: 'image', file: segment.file }
    }
    if (segment.type === 'topic') {
      if (typeof segment.topic !== 'string') throw new Error(`${sourcePath} segments[${index}].topic 须是字符串`)
      const topic = parseTopicDraft(segment.topic)[0]
      const [valid] = parseTopics(topic ? [topic] : [], sourcePath)
      if (!valid || parseTopicDraft(segment.topic).length !== 1) throw new Error(`${sourcePath} segments[${index}].topic 不合法`)
      return { type: 'topic', topic: valid }
    }
    throw new Error(`${sourcePath} segments[${index}].type 不合法`)
  })
}

export function postSegmentText(segments: readonly PostSegment[], formatTopics: (topics: readonly string[]) => string = (topics) => topics.map((topic) => `#${topic}`).join(' ')): string {
  return segments.flatMap((segment) => {
    if (segment.type === 'text') return segment.text.trim() ? [segment.text.trim()] : []
    if (segment.type === 'topic') return [formatTopics([segment.topic])]
    return []
  }).join('\n\n')
}

export function postSegmentBody(segments: readonly PostSegment[]): string {
  return segments.filter((segment): segment is Extract<PostSegment, { type: 'text' }> => segment.type === 'text').map((segment) => segment.text).join('\n')
}

export function postSegmentImages(segments: readonly PostSegment[]): string[] {
  return segments.flatMap((segment) => segment.type === 'image' ? [segment.file] : [])
}

export function postSegmentTopics(segments: readonly PostSegment[]): string[] {
  return segments.flatMap((segment) => segment.type === 'topic' ? [segment.topic] : [])
}
