import { useQuery } from '@tanstack/react-query'
import type { StudioLine } from '../../../src/core/ship.ts'
import { platformKitQuery } from '../lib/query.ts'

/** 平台预览只使用平台资料中已经维护的账号身份，不生成默认昵称或头像。 */
export function usePreviewIdentity(line: string) {
  const kit = useQuery(platformKitQuery(line as StudioLine))
  return kit.data?.positioning.base ?? null
}
