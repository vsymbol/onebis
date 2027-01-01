import type { Entry } from '@napi-rs/keyring'
import { keyringCall } from '../core/keyring.ts'
import { apiText } from '../locale/apiCopy.ts'

const KEYRING_UNAVAILABLE = apiText('zh', 'keyringUnavailable')

function call<T>(remoteId: string, run: (entry: Entry) => T): T {
  return keyringCall(`llm-remote:${remoteId}`, run, KEYRING_UNAVAILABLE)
}

export type RemoteSecretStore = {
  get(remoteId: string): string
  set(remoteId: string, apiKey: string): void
  delete(remoteId: string): boolean
}

/** 远程模型 API 密钥属于高价值第三方凭据，继续保存在当前用户的系统钥匙串中。 */
export const systemRemoteSecrets: RemoteSecretStore = {
  get: (remoteId) => call(remoteId, (entry) => entry.getPassword() ?? ''),
  set: (remoteId, apiKey) => {
    call(remoteId, (entry) => entry.setPassword(apiKey))
  },
  delete: (remoteId) => call(remoteId, (entry) => entry.deletePassword()),
}

export function memoryRemoteSecrets(initial: Record<string, string> = {}): RemoteSecretStore & {
  values: Map<string, string>
} {
  const values = new Map(Object.entries(initial))
  return {
    values,
    get: (remoteId) => values.get(remoteId) ?? '',
    set: (remoteId, apiKey) => values.set(remoteId, apiKey),
    delete: (remoteId) => values.delete(remoteId),
  }
}
