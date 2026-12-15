import { systemSecrets } from '../core/secrets.ts'

export type RemoteSecretStore = {
  get(remoteId: string): string
  set(remoteId: string, apiKey: string): void
  delete(remoteId: string): boolean
}

export const systemRemoteSecrets: RemoteSecretStore = {
  get: (remoteId) => systemSecrets.get(`llm-remote:${remoteId}`),
  set: (remoteId, apiKey) => systemSecrets.set(`llm-remote:${remoteId}`, apiKey),
  delete: (remoteId) => systemSecrets.delete(`llm-remote:${remoteId}`),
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
