/** 新建稿件后，在列表里记住哪一行是刚创建的，用来播放一次 0fr → 1fr 的展开入场。 */
let pendingId: string | null = null

export function markJustCreated(id: string) {
  pendingId = id
}

export function takeJustCreated(): string | null {
  const id = pendingId
  pendingId = null
  return id
}
