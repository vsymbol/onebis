import { useSyncExternalStore } from 'react'

export type ColorSchemeName = 'light' | 'dark'
export type ColorSchemePreference = 'system' | ColorSchemeName

const COLOR_SCHEME_KEY = 'color-scheme'

const META = 'meta[name="color-scheme"]'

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

const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

/** 设置页和底栏按钮共用这一份偏好，改动会同步到页面和本机记录。 */
export function setColorSchemePreference(next: ColorSchemePreference) {
  preference = next
  const meta = schemeMeta()
  if (meta) meta.content = contentFromPreference(next)
  try {
    if (next === 'system') localStorage.removeItem(COLOR_SCHEME_KEY)
    else localStorage.setItem(COLOR_SCHEME_KEY, next)
  } catch {
    // 存不下也要改当前页。
  }
  emit()
}

function colorSchemePreference(): ColorSchemePreference {
  return preference
}

export function toggleColorScheme() {
  const meta = schemeMeta()
  if (!meta) return
  const system = systemScheme()
  const next = colorSchemeAfterToggle(renderedScheme(meta.content, system), system)
  setColorSchemePreference(next)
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
  const meta = schemeMeta()
  if (meta) meta.content = contentFromPreference(preference)
  window.addEventListener('storage', (event) => {
    if (event.key !== COLOR_SCHEME_KEY) return
    preference = preferenceFromStored(event.newValue)
    const current = schemeMeta()
    if (current) current.content = contentFromPreference(preference)
    emit()
  })
}
