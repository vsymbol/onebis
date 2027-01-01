import type { Entry } from '@napi-rs/keyring'
import { keyringCall } from '../core/keyring.ts'
import { apiText } from '../locale/apiCopy.ts'

const ACCOUNT = 'platform-login:sspai'

function call<T>(run: (entry: Entry) => T): T {
  return keyringCall(ACCOUNT, run, apiText('zh', 'platformCredentialUnavailable'))
}

export function readSspaiLoginToken(): string {
  return call((entry) => entry.getPassword() ?? '').trim()
}

export function saveSspaiLoginToken(token: string): void {
  call((entry) => {
    entry.setPassword(token)
  })
}

export function clearSspaiLoginToken(): void {
  call((entry) => {
    entry.deletePassword()
  })
}

/** 设置页只关心是否连上；钥匙串不可用时按未登录显示，保存时再给出具体错误。 */
export function sspaiLoginConnected(): boolean {
  try {
    return Boolean(readSspaiLoginToken())
  } catch {
    return false
  }
}
