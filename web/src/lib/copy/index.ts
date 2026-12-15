import type { StudioLocale } from '../../../../src/locale.ts'
import { copyEn } from './en.ts'
import { copyZh } from './zh.ts'

export type StudioCopy = typeof copyZh

export function copyOf(locale: StudioLocale): StudioCopy {
  return locale === 'en' ? copyEn : copyZh
}
