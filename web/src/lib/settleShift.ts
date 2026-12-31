const buckets = new Map<string, Map<string, number>>()
const pendingShift = new WeakMap<HTMLElement, number>()
const shiftAnim = new WeakMap<HTMLElement, Animation>()
let shiftFrame = 0
const shiftQueue: HTMLElement[] = []
let shiftHold: Promise<void> | null = null
let shiftHolds = 0
let releaseHold: (() => void) | null = null

/** 文档视图过渡在捕获之后若再改位移，会中止整次过渡。过渡结束前只先摆到旧位置。 */
export function beginShiftHold(): void {
  shiftHolds += 1
  if (!shiftHold) {
    shiftHold = new Promise((resolve) => {
      releaseHold = resolve
    })
  }
}

export function releaseShiftHold(): void {
  if (shiftHolds === 0) return
  shiftHolds -= 1
  if (shiftHolds > 0) return
  const release = releaseHold
  releaseHold = null
  shiftHold = null
  release?.()
}

function queueFlush() {
  const hold = shiftHold
  if (hold) {
    hold.then(() => {
      if (!shiftFrame) shiftFrame = requestAnimationFrame(flushShifts)
    })
    return
  }
  if (!shiftFrame) shiftFrame = requestAnimationFrame(flushShifts)
}

function flushShifts() {
  shiftFrame = 0
  const items = shiftQueue.splice(0)
  const easing = token('--ease-spring') || 'ease'
  const duration = Number.parseFloat(token('--duration-panel')) || 240
  for (const item of items) {
    const delta = pendingShift.get(item)
    pendingShift.delete(item)
    if (delta == null || !item.isConnected) continue
    item.style.transform = ''
    const anim = item.animate(
      [{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }],
      { duration, easing, fill: 'backwards' },
    )
    shiftAnim.set(item, anim)
  }
}

let pointerDrag = false

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** 指针拖拽已经把卡片带到落点，这次结构提交只刷新位置读数，不再补一次位移动画。 */
export function notePointerDrag(): void {
  pointerDrag = true
}

export function consumePointerDrag(): boolean {
  const value = pointerDrag
  pointerDrag = false
  return value
}

/** 换稿时丢掉上一份稿件的读数：新稿的卡片是另一批，不该按旧位置补间。 */
export function resetShift(bucket: string): void {
  buckets.delete(bucket)
}

/**
 * 记下同一组节点的 offsetTop。下次提交若位置变了，从旧位置补到新位置。
 * 读数按组名保留，列表换稿时节点重挂也不会丢掉上一帧的位置。
 * offsetTop 不随滚动改变，所以滚动本身不会触发补间。
 * 同一轮文档视图过渡会在捕获之后取消或中止刚启动的位移，所以先摆到旧位置，过渡结束后再补间。
 * 减少动态时只刷新读数。
 */
export function shiftItems(
  container: ParentNode | null,
  selector: string,
  keyOf: (el: HTMLElement) => string,
  animate = true,
  bucket = selector,
): Set<string> {
  const moved = new Set<string>()
  if (!container || typeof document === 'undefined') return moved
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const items = [...container.querySelectorAll<HTMLElement>(selector)]
  let previous = buckets.get(bucket)
  if (!previous) {
    previous = new Map()
    buckets.set(bucket, previous)
  }
  const seeded = previous.size > 0
  const seen = new Set<string>()
  for (const item of items) {
    const key = keyOf(item)
    if (!key) continue
    seen.add(key)
    const next = item.offsetTop
    const prev = previous.get(key)
    if (prev == null) {
      if (seeded) moved.add(key)
    } else if (Math.abs(prev - next) >= 1) {
      moved.add(key)
      if (animate && !reduce) {
        const delta = (pendingShift.get(item) ?? 0) + (prev - next)
        shiftAnim.get(item)?.cancel()
        item.style.transform = `translateY(${delta}px)`
        if (!pendingShift.has(item)) shiftQueue.push(item)
        pendingShift.set(item, delta)
        queueFlush()
      }
    }
    previous.set(key, next)
  }
  for (const key of previous.keys()) {
    if (!seen.has(key)) previous.delete(key)
  }
  return moved
}

/** 刚被搬动、插入的那一块，沿书封蓝闪一下边，不改变它的位置。 */
export function flashEdge(el: HTMLElement | null): void {
  if (!el || typeof document === 'undefined') return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const color = token('--color-accent')
  if (!color) return
  const duration = Number.parseFloat(token('--duration-fast')) || 150
  const easing = token('--ease-effect') || 'ease'
  el.animate(
    [{ boxShadow: `inset 0 0 0 1.5px ${color}` }, { boxShadow: 'inset 0 0 0 0 transparent' }],
    { duration, easing },
  )
}
