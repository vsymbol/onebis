import { apiText } from '../locale/apiCopy.ts'
import type { StudioLocale } from '../locale.ts'
import { LINE_OUTLETS, mergeShip, parseShip, type FileMetaPatch, type ShipOutlet, type StudioLine } from './ship.ts'

/** 发布记录不算正文改动，不会把审校稿退回起草。 */
export function applyMeta(
  file: Record<string, unknown>,
  patch: FileMetaPatch,
  line: StudioLine,
  sourcePath: string,
  locale: StudioLocale = 'zh',
): string | null {
  const outlets: readonly ShipOutlet[] = LINE_OUTLETS[line]
  if (patch.ship != null) {
    try {
      file.ship = mergeShip(parseShip(file.ship, outlets, sourcePath), patch.ship, outlets, sourcePath)
    } catch (err) {
      return err instanceof Error ? err.message : apiText(locale, 'shipInvalid')
    }
  }
  return null
}
