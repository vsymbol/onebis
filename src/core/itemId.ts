/** 在已有 id 之后取下一个两位以上的数字 id。不复用已有编号。 */
export function nextNumericId(existing: readonly string[]): string {
  const used = new Set(existing)
  let n = 1
  for (const id of existing) {
    const matched = /^(\d+)$/.exec(id)
    if (matched?.[1]) n = Math.max(n, Number(matched[1]) + 1)
  }
  for (;;) {
    const id = String(n).padStart(2, '0')
    if (!used.has(id)) return id
    n += 1
  }
}
