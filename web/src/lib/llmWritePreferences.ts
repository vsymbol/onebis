import {
  defaultWriteSchemeIds,
  selectedWriteSchemes,
} from '../../../src/llm/schemes.ts'

const WRITE_SCHEME_PREFERENCES_PREFIX = 'studio-llm-write-schemes:'

function preferenceKey(field: string): string {
  return `${WRITE_SCHEME_PREFERENCES_PREFIX}${encodeURIComponent(field)}`
}

function validSchemeIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const ids = value.filter((item): item is string => typeof item === 'string')
  return selectedWriteSchemes(ids).map((row) => row.id)
}

export function readWriteSchemeIds(field: string): string[] {
  if (typeof localStorage === 'undefined') return defaultWriteSchemeIds()
  const raw = localStorage.getItem(preferenceKey(field))
  if (raw == null) return defaultWriteSchemeIds()
  return validSchemeIds(raw.split(',')) ?? defaultWriteSchemeIds()
}

export function rememberWriteSchemeIds(field: string, ids: string[]): void {
  if (typeof localStorage === 'undefined') return
  const selectedIds = selectedWriteSchemes(ids).map((row) => row.id)
  localStorage.setItem(preferenceKey(field), selectedIds.join(','))
}

export function resetWriteSchemeIds(field: string): void {
  if (typeof localStorage === 'undefined') return
  localStorage.removeItem(preferenceKey(field))
}
