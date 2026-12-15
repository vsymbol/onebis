/**
 * 跨栏目导航前先取目标页的列表和第一篇正文，再让视图过渡拍新快照。
 * 这样三栏骨架和顶栏落到新内容时已经填好，不会先闪一帧加载骨架。
 */
export type DeskRouteResolve = (href: string) => Promise<string | null>

type Entry = { prefix: string; resolve: DeskRouteResolve }

const entries: Entry[] = []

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
  const path = href.split(/[?#]/)[0] ?? ''
  const entry = entryFor(path)
  if (!entry) return null
  try {
    return await entry.resolve(href)
  } catch {
    return null
  }
}
