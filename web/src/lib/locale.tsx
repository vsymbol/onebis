import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { StudioLocale } from '../../../src/locale.ts'
import { copyOf } from './copy/index.ts'

export type LocalePreference = 'system' | StudioLocale

const LOCALE_STORAGE_KEY = 'studio-locale'

let activeLocale: StudioLocale = 'zh'

export function getLocale(): StudioLocale {
  return activeLocale
}

export function localeFromLanguages(languages: readonly string[]): StudioLocale {
  for (const raw of languages) {
    if (raw.trim().toLowerCase().split(/[-_]/)[0] === 'zh') return 'zh'
  }
  return 'en'
}

function readSystemLocale(): StudioLocale {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'zh'
  const list = navigator.languages?.length ? navigator.languages : navigator.language ? [navigator.language] : []
  if (list.length === 0) return 'zh'
  return localeFromLanguages(list)
}

function readPreference(): LocalePreference {
  if (typeof localStorage === 'undefined') return 'system'
  const raw = localStorage.getItem(LOCALE_STORAGE_KEY)
  if (raw === 'system' || raw === 'zh' || raw === 'en') return raw
  return 'system'
}

export function resolveLocale(preference: LocalePreference, system = readSystemLocale()): StudioLocale {
  return preference === 'system' ? system : preference
}

function writePreference(preference: LocalePreference) {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(LOCALE_STORAGE_KEY, preference)
}

function applyDocument(locale: StudioLocale) {
  if (typeof document === 'undefined') return
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
  document.title = copyOf(locale).appTitle
}

activeLocale = resolveLocale(readPreference())
applyDocument(activeLocale)

type LocaleContextValue = {
  locale: StudioLocale
  preference: LocalePreference
  setPreference: (preference: LocalePreference) => void
}

const LocaleContext = createContext<LocaleContextValue | null>(null)

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<LocalePreference>(readPreference)
  const [system, setSystem] = useState(readSystemLocale)
  const locale = preference === 'system' ? system : preference
  activeLocale = locale

  useEffect(() => {
    applyDocument(locale)
  }, [locale])

  useEffect(() => {
    function onLanguage() {
      setSystem(readSystemLocale())
    }
    window.addEventListener('languagechange', onLanguage)
    return () => window.removeEventListener('languagechange', onLanguage)
  }, [])

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      preference,
      setPreference(next) {
        writePreference(next)
        activeLocale = resolveLocale(next)
        setPreferenceState(next)
      },
    }),
    [locale, preference],
  )

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

export function useLocale(): LocaleContextValue {
  const value = useContext(LocaleContext)
  if (!value) throw new Error('useLocale must be used within LocaleProvider')
  return value
}

export function useCopy() {
  const { locale } = useLocale()
  return copyOf(locale)
}
