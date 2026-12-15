const TOPIC_NAME = /^[\u4e00-\u9fffA-Za-z0-9]+$/

export function formatXhsTopics(topics: readonly string[]): string {
  return topics.map((topic) => `#${topic}`).join(' ')
}

export function parseTopicDraft(raw: string): string[] {
  const seen = new Set<string>()
  const topics: string[] = []
  for (const part of raw.split(/\s+/)) {
    const name = part.replace(/^#+/, '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    topics.push(name)
  }
  return topics
}

export function parseTopics(value: unknown, sourcePath: string): string[] {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(`${sourcePath} topics 须是数组`)
  const seen = new Set<string>()
  const topics: string[] = []
  for (let i = 0; i < value.length; i++) {
    const name = String(value[i] ?? '').replace(/^#+/, '').trim()
    if (!TOPIC_NAME.test(name)) throw new Error(`${sourcePath} topics[${i}] 不合法`)
    if (seen.has(name)) continue
    seen.add(name)
    topics.push(name)
  }
  return topics
}
