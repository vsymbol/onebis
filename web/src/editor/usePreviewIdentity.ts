import { useQuery } from '@tanstack/react-query'
import { accountQuery } from '../lib/query.ts'
import { useCopy } from '../lib/locale.tsx'

const CHANNEL_KEYS: Record<string, string> = { 'wechat-channels': 'channels' }

export type PreviewIdentity = {
  name: string
  promise: string
  handle?: string
  title?: string
  location?: string
  avatarUrl?: string
  placeholder?: boolean
}

/** 知乎作者简介取平台资料的一句话定位；占位身份或未填写时用平台通用说明，不编造账号资料。 */
export function previewAuthorBio(identity: PreviewIdentity | null, fallback: string): string {
  if (!identity || identity.placeholder) return fallback
  return identity.promise.trim() || fallback
}

/** 公众号主页简介只读平台资料里已有的一句话定位；占位身份或与名称重复时留空，不编造资料。 */
export function previewProfileBio(identity: PreviewIdentity | null): string {
  if (!identity || identity.placeholder) return ''
  const promise = identity.promise.trim()
  return promise && promise !== identity.name.trim() ? promise : ''
}

/** 平台账号标识按客户端习惯补一个前导 @；未填写时不显示，不根据昵称生成。 */
export function previewHandle(identity: PreviewIdentity | null): string {
  const handle = identity && !identity.placeholder ? identity.handle?.trim() ?? '' : ''
  if (!handle) return ''
  return handle.startsWith('@') ? handle : `@${handle}`
}

/** 平台预览优先使用平台资料里已经维护的账号身份；未配置时显示渠道名和首字头像占位，不编造账号名。 */
export function usePreviewIdentity(line: string): PreviewIdentity | null {
  const copy = useCopy()
  const account = useQuery(accountQuery(line))
  if (account.isPending) return null
  const data = account.data
  const name = data?.name.trim() ?? ''
  const promise = data?.promise.trim() ?? ''
  const handle = data?.handle?.trim() ?? ''
  const title = data?.title?.trim() ?? ''
  const location = data?.location?.trim() ?? ''
  if (name || promise) {
    return {
      name: name || promise,
      promise: promise || name,
      ...(handle ? { handle } : {}),
      ...(title ? { title } : {}),
      ...(location ? { location } : {}),
      ...(data?.avatarUrl ? { avatarUrl: data.avatarUrl } : {}),
    }
  }
  const channelName = copy.channel[(CHANNEL_KEYS[line] ?? line) as keyof typeof copy.channel] ?? line
  return { name: channelName, promise: channelName, placeholder: true }
}
