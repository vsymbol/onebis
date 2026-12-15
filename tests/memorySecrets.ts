import type { SecretStore } from '../src/core/secrets.ts'

export function memorySecrets(initial: Record<string, string> = {}): SecretStore {
  const values = new Map(Object.entries(initial))
  return {
    get: (name) => values.get(name) ?? '',
    set: (name, value) => values.set(name, value),
    delete: (name) => values.delete(name) ?? false,
  }
}
