import type { StudioLocale } from '../locale.ts'
import { apiText } from '../locale/apiCopy.ts'
import type { Readiness } from './exportGate.ts'

export type ExportHold = 'incomplete' | 'unreadable'

/** 缺项说明只看 readiness。不点名某一栏，也不按平台另写一句。 */
export function exportHold(readiness: Readiness | null | undefined): ExportHold | null {
  if (!readiness || readiness.exportReady) return null
  if (readiness.notice) return 'unreadable'
  if (readiness.items.some((item) => !item.done)) return 'incomplete'
  return null
}

/** 还不能导出时的说明。顶栏悬停用界面文案，接口和复制失败用这一句。 */
export function exportBlockMessage(readiness: Readiness, locale: StudioLocale): string {
  return apiText(locale, exportHold(readiness) === 'unreadable' ? 'contentUnreadable' : 'exportBlocked')
}
