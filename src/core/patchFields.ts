const PATCH_META_KEYS = new Set(['expectedRevision', 'clientId', 'generatedText'])

/** 补丁里真正提交的字段；修订号、客户端标识和生成稿标记不算改动。 */
export function changedFields(patch: Record<string, unknown>): string[] {
  return Object.keys(patch).filter((key) => !PATCH_META_KEYS.has(key) && patch[key] !== undefined)
}
