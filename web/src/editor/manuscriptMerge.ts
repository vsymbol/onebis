import type { Block } from '../../../src/core/blocks.ts'

export type MergeResult<T> = {
  value: T
  conflicts: string[]
}

function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/** 标量、数组和嵌套元数据都按整个字段判断，不把话题或发布设置拆成隐式集合合并。 */
export function mergeFields<T extends object>(
  base: T,
  local: T,
  remote: T,
  fields: readonly (keyof T & string)[],
): MergeResult<T> {
  const value = { ...local }
  const conflicts: string[] = []
  for (const field of fields) {
    const localChanged = !same(local[field], base[field])
    const remoteChanged = !same(remote[field], base[field])
    if (!localChanged) {
      value[field] = remote[field]
    } else if (remoteChanged && !same(local[field], remote[field])) {
      conflicts.push(field)
    }
  }
  return { value, conflicts }
}

/** 远端已经包含的修改可以推进已保存基线；本地仍不同的字段保留旧基线。 */
export function advanceFieldBaseline<T extends object>(
  saved: T,
  base: T,
  local: T,
  remote: T,
  fields: readonly (keyof T & string)[],
): T {
  const value = { ...saved }
  for (const field of fields) {
    const localChanged = !same(local[field], base[field])
    const remoteChanged = !same(remote[field], base[field])
    if (!localChanged || (remoteChanged && same(local[field], remote[field]))) value[field] = remote[field]
  }
  return value
}

export function advanceBlockBaseline(
  saved: readonly Block[],
  base: readonly Block[],
  local: readonly Block[],
  remote: readonly Block[],
): Block[] {
  if (same(local, base) || same(local, remote)) return remote as Block[]
  if (saved.length !== base.length || local.length !== base.length || remote.length !== base.length) {
    return saved as Block[]
  }
  return saved.map((block, index) => {
    const mine = local[index]
    const localChanged = !same(mine, base[index])
    const remoteChanged = !same(remote[index], base[index])
    return !localChanged || (remoteChanged && same(mine, remote[index])) ? (remote[index] as Block) : block
  })
}

function blockShape(blocks: readonly Block[]): string {
  return blocks.map((block) => block.type).join('|')
}

/**
 * 块没有持久化 ID，只能在双方都未增删、移动或换类型时按索引做整块合并。
 * 同一块的双方修改不做字符级拼接，避免生成语义断裂的段落。
 */
export function mergeBlocks(
  base: readonly Block[],
  local: readonly Block[],
  remote: readonly Block[],
  options: { localStructureChanged?: boolean } = {},
): MergeResult<{ blocks: Block[] }> {
  const remoteStructureChanged =
    remote.length !== base.length || blockShape(remote) !== blockShape(base)
  const localStructureChanged =
    options.localStructureChanged === true ||
    local.length !== base.length ||
    blockShape(local) !== blockShape(base)
  const localBlocksChanged = !same(local, base)
  const remoteBlocksChanged = !same(remote, base)

  if (!localBlocksChanged) {
    return { value: { blocks: remote as Block[] }, conflicts: [] }
  }
  if (localStructureChanged && !remoteBlocksChanged) {
    return { value: { blocks: local as Block[] }, conflicts: [] }
  }
  if ((remoteStructureChanged && localBlocksChanged) || (localStructureChanged && remoteBlocksChanged)) {
    return { value: { blocks: local as Block[] }, conflicts: ['blocks'] }
  }

  const blocks = [...local]
  const conflicts: string[] = []
  for (let index = 0; index < base.length; index += 1) {
    const before = base[index]
    const mine = local[index]
    const theirs = remote[index]
    const mineChanged = !same(mine, before)
    const theirsChanged = !same(theirs, before)
    if (!mineChanged) {
      blocks[index] = theirs
    } else if (theirsChanged && !same(mine, theirs)) {
      conflicts.push(`blocks.${index}`)
    }
  }
  return { value: { blocks }, conflicts }
}
