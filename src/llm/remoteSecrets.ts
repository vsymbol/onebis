import { Entry } from '@napi-rs/keyring'

const KEYRING_SERVICE = 'onebis'

function keyringCall<T>(remoteId: string, run: (entry: Entry) => T): T {
  try {
    return run(new Entry(KEYRING_SERVICE, `llm-remote:${remoteId}`))
  } catch (error) {
    throw new Error('系统钥匙串不可用，无法安全保存或读取 API 密钥，请检查系统钥匙串服务是否已解锁后重试', { cause: error })
  }
}

export type RemoteSecretStore = {
  get(remoteId: string): string
  set(remoteId: string, apiKey: string): void
  delete(remoteId: string): boolean
}

/** 远程模型 API 密钥属于高价值第三方凭据，继续保存在当前用户的系统钥匙串中。 */
export const systemRemoteSecrets: RemoteSecretStore = {
  get: (remoteId) => keyringCall(remoteId, (entry) => entry.getPassword() ?? ''),
  set: (remoteId, apiKey) => {
    keyringCall(remoteId, (entry) => entry.setPassword(apiKey))
  },
  delete: (remoteId) => keyringCall(remoteId, (entry) => entry.deletePassword()),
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
