/** 字段卡的字数计数统一写成「当前数量 / 上限」。 */
export function fieldCount(count: number, max: number): string {
  return `${count} / ${max}`
}
