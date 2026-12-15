import { randomBytes } from 'node:crypto'
import { Entry } from '@napi-rs/keyring'

const KEYRING_SERVICE = 'onebis'

export type SecretStore = {
  get(name: string): string
  set(name: string, value: string): void
  delete(name: string): boolean
}

class KeyringUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('系统钥匙串不可用，无法安全保存或读取本机凭据，请检查系统钥匙串服务是否已解锁后重试', { cause })
    this.name = 'KeyringUnavailableError'
  }
}

function keyringFailure(cause: unknown): never {
  throw new KeyringUnavailableError(cause)
}

/** 生成一条 32 字节随机令牌并写入系统凭据库；Desk 与 MCP 使用同一强度。 */
export function newSecret(secrets: SecretStore, name: string): string {
  const value = randomBytes(32).toString('base64url')
  secrets.set(name, value)
  return value
}

/** 生产环境只使用操作系统凭据库，不把秘密写入普通配置文件。 */
export const systemSecrets: SecretStore = {
  get(name) {
    try {
      return new Entry(KEYRING_SERVICE, name).getPassword() ?? ''
    } catch (error) {
      return keyringFailure(error)
    }
  },
  set(name, value) {
    try {
      new Entry(KEYRING_SERVICE, name).setPassword(value)
    } catch (error) {
      keyringFailure(error)
    }
  },
  delete(name) {
    try {
      return new Entry(KEYRING_SERVICE, name).deletePassword()
    } catch (error) {
      return keyringFailure(error)
    }
  },
}
