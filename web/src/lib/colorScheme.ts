import { useSyncExternalStore } from 'react'
import { prefersReducedMotion } from './motion.ts'

export type ColorSchemeName = 'light' | 'dark'
export type ColorSchemePreference = 'system' | ColorSchemeName
export type RevealPoint = { x: number; y: number }

const COLOR_SCHEME_KEY = 'color-scheme'

const META = 'meta[name="color-scheme"]'
const POINT_FRESH_MS = 1000

function oppositeScheme(rendered: ColorSchemeName): ColorSchemeName {
  return rendered === 'dark' ? 'light' : 'dark'
}

export function renderedScheme(content: string | null | undefined, system: ColorSchemeName): ColorSchemeName {
  if (content === 'light' || content === 'dark') return content
  return system
}

export function preferenceFromStored(value: string | null | undefined): ColorSchemePreference {
  return value === 'light' || value === 'dark' ? value : 'system'
}

export function contentFromPreference(preference: ColorSchemePreference): ColorSchemeName | 'light dark' {
  return preference === 'system' ? 'light dark' : preference
}

/** 点击底栏按钮后的偏好：切到当前画面的反面；与系统一致时恢复跟随系统。 */
export function colorSchemeAfterToggle(
  rendered: ColorSchemeName,
  system: ColorSchemeName,
): ColorSchemePreference {
  const target = oppositeScheme(rendered)
  return target === system ? 'system' : target
}

/** 径向揭示的终点半径：从点击点覆盖到视口最远角所需的距离（向上取整到像素）。 */
export function circleRevealRadius(x: number, y: number, width: number, height: number): number {
  const dx = Math.max(x, width - x)
  const dy = Math.max(y, height - y)
  return Math.ceil(Math.hypot(dx, dy))
}

function systemScheme(): ColorSchemeName {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function schemeMeta(): HTMLMetaElement | null {
  return document.querySelector<HTMLMetaElement>(META)
}

function readPreference(): ColorSchemePreference {
  if (typeof localStorage === 'undefined') return 'system'
  try {
    return preferenceFromStored(localStorage.getItem(COLOR_SCHEME_KEY))
  } catch {
    return 'system'
  }
}

let preference: ColorSchemePreference = readPreference()
/** 已经请求、但可能还在过渡里的目标偏好；过渡期间再点按它算下一档。 */
let desired: ColorSchemePreference = preference
let lastPoint: { point: RevealPoint; at: number } | null = null
let lastOrigin: RevealPoint | null = null
let activeTransition = false
let queuedApply: (() => void) | null = null
let queuedOrigin: RevealPoint | null = null

const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function freshPoint(): RevealPoint | null {
  if (!lastPoint || Date.now() - lastPoint.at > POINT_FRESH_MS) return null
  return lastPoint.point
}

type ToggleLike = { clientX?: number; clientY?: number; currentTarget?: EventTarget | null }

function pointFromEvent(event?: ToggleLike): RevealPoint | undefined {
  if (!event) return undefined
  if (typeof event.clientX === 'number' && typeof event.clientY === 'number' && (event.clientX !== 0 || event.clientY !== 0)) {
    return { x: event.clientX, y: event.clientY }
  }
  const el = event.currentTarget
  if (el && typeof (el as Element).getBoundingClientRect === 'function') {
    const box = (el as Element).getBoundingClientRect()
    if (box.width > 0 || box.height > 0) return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  }
  return undefined
}

function resolveOrigin(point?: RevealPoint): RevealPoint {
  if (point) return point
  const fresh = freshPoint()
  if (fresh) return fresh
  if (typeof window === 'undefined') return { x: 0, y: 0 }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 }
}

/**
 * 明暗切换做一次根视图过渡：旧画面垫底，新画面从点击点径向揭示到最远角（500ms expressive default）。
 * 减弱动态或不支持 View Transition 时直接落定；过渡期间再次切换会排队，等上一次 finished 后按最新偏好再切一次。
 */
function withColorSchemeTransition(run: () => void, point?: RevealPoint) {
  const start = typeof document.startViewTransition === 'function' ? document.startViewTransition.bind(document) : undefined
  if (!start || prefersReducedMotion()) {
    queuedApply = null
    run()
    return
  }
  if (activeTransition) {
    queuedApply = run
    queuedOrigin = point ?? null
    return
  }
  const root = document.documentElement
  activeTransition = true
  const origin = resolveOrigin(point)
  lastOrigin = origin
  root.style.setProperty('--theme-x', `${Math.round(origin.x)}px`)
  root.style.setProperty('--theme-y', `${Math.round(origin.y)}px`)
  root.style.setProperty('--theme-r', `${circleRevealRadius(origin.x, origin.y, window.innerWidth, window.innerHeight)}px`)
  root.dataset.themeSwitch = 'true'
  const cleanup = () => {
    delete root.dataset.themeSwitch
    root.style.removeProperty('--theme-x')
    root.style.removeProperty('--theme-y')
    root.style.removeProperty('--theme-r')
  }
  let transition: ReturnType<typeof start>
  try {
    transition = start(run)
  } catch {
    activeTransition = false
    queuedApply = null
    queuedOrigin = null
    cleanup()
    run()
    return
  }
  const done = () => {
    activeTransition = false
    const next = queuedApply
    const nextPoint = queuedOrigin ?? lastOrigin
    queuedApply = null
    queuedOrigin = null
    if (next) {
      withColorSchemeTransition(next, nextPoint ?? undefined)
      return
    }
    cleanup()
  }
  void transition.finished.then(done, done)
}

/** 设置页和底栏按钮共用这一份偏好；偏好与本机记录立即更新，画面颜色交给视图过渡回调去改。 */
export function setColorSchemePreference(next: ColorSchemePreference, point?: RevealPoint) {
  desired = next
  preference = next
  try {
    if (next === 'system') localStorage.removeItem(COLOR_SCHEME_KEY)
    else localStorage.setItem(COLOR_SCHEME_KEY, next)
  } catch {
    // 存不下也要改当前页。
  }
  emit()
  const apply = () => {
    const meta = schemeMeta()
    if (meta) meta.content = contentFromPreference(next)
  }
  if (typeof document === 'undefined') apply()
  else withColorSchemeTransition(apply, point)
}

function colorSchemePreference(): ColorSchemePreference {
  return preference
}

export function toggleColorScheme(event?: ToggleLike) {
  const meta = schemeMeta()
  if (!meta) return
  const system = systemScheme()
  const current: ColorSchemeName = desired === 'system' ? system : desired
  const next = colorSchemeAfterToggle(current, system)
  setColorSchemePreference(next, pointFromEvent(event))
}

function subscribeColorScheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useColorSchemePreference(): ColorSchemePreference {
  return useSyncExternalStore(subscribeColorScheme, colorSchemePreference, () => 'system')
}

let bound = false

export function bindColorSchemeStorage() {
  if (bound || typeof window === 'undefined') return
  bound = true
  preference = readPreference()
  desired = preference
  const meta = schemeMeta()
  if (meta) meta.content = contentFromPreference(preference)
  window.addEventListener(
    'pointerdown',
    (event) => {
      if (typeof event.clientX === 'number' && typeof event.clientY === 'number') {
        lastPoint = { point: { x: event.clientX, y: event.clientY }, at: Date.now() }
      }
    },
    true,
  )
  window.addEventListener('storage', (event) => {
    if (event.key !== COLOR_SCHEME_KEY) return
    preference = preferenceFromStored(event.newValue)
    desired = preference
    const current = schemeMeta()
    if (current) current.content = contentFromPreference(preference)
    emit()
  })
}