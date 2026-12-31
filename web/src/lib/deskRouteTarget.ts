/**
 * 跨栏目导航前先取目标页的列表和第一篇正文，再让视图过渡拍新快照。
 * 这样三栏骨架和顶栏落到新内容时已经填好，不会先闪一帧加载骨架。
 */
export type DeskRouteResolve = (href: string) => Promise<string | null>

/** 去掉查询串和哈希，只保留站内路径。 */
export function pathOnly(href: string): string {
  return href.split(/[?#]/)[0] ?? ''
}

type Entry = { prefix: string; resolve: DeskRouteResolve }

const entries: Entry[] = []

let pendingNav = ''
const pendingListeners = new Set<() => void>()

/** 导航一开始就点亮目标平台，平台栏的选中底和图标不用等新页面提交。 */
export function setPendingDeskNav(href: string | null): void {
  const next = href ?? ''
  if (next === pendingNav) return
  pendingNav = next
  for (const listener of pendingListeners) listener()
}

export function getPendingDeskNav(): string {
  return pendingNav
}

export function subscribePendingDeskNav(listener: () => void): () => void {
  pendingListeners.add(listener)
  return () => pendingListeners.delete(listener)
}

/** 按路径前缀登记取数。同一前缀只保留最后登记的一份。 */
export function registerDeskRoute(prefix: string, resolve: DeskRouteResolve): void {
  const index = entries.findIndex((entry) => entry.prefix === prefix)
  if (index >= 0) entries[index] = { prefix, resolve }
  else entries.push({ prefix, resolve })
}

function entryFor(path: string): Entry | null {
  return entries.find((entry) => path === entry.prefix || path.startsWith(`${entry.prefix}/`)) ?? null
}

/** 返回可以直接打开的地址；没有登记或取数失败时返回 null，调用方照常导航。 */
export async function resolveDeskTarget(href: string): Promise<string | null> {
  const entry = entryFor(pathOnly(href))
  if (!entry) return null
  try {
    return await entry.resolve(href)
  } catch {
    return null
  }
}
