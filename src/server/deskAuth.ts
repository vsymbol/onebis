import { createHash, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { newSecret, systemSecrets, type SecretStore } from '../core/secrets.ts'
import { DESK_AUTH_COOKIE } from '../http.ts'

const DESK_TOKEN_KEY = 'desk:access-token'

/** 环境变量用于自动化和显式部署；普通启动复用系统钥匙串中的同一条令牌。 */
export function deskToken(secrets: SecretStore = systemSecrets): string {
  const configured = process.env.ONEBIS_DESK_TOKEN?.trim()
  if (configured) return configured
  return secrets.get(DESK_TOKEN_KEY) || newSecret(secrets, DESK_TOKEN_KEY)
}

type DeskAuthState = { token: string; digest: Buffer }
const DESK_AUTH_STATE = 'onebis.deskAuth'
const globalRef = globalThis as typeof globalThis & { [DESK_AUTH_STATE]?: DeskAuthState }
// Vite 会把配置里的插件模块另行打包；进程级状态保证启动链接与请求校验使用同一个令牌。
if (!globalRef[DESK_AUTH_STATE]) {
  const token = deskToken()
  globalRef[DESK_AUTH_STATE] = { token, digest: createHash('sha256').update(token).digest() }
}
const state = globalRef[DESK_AUTH_STATE]!

function matches(value: string | undefined): boolean {
  if (!value) return false
  const digest = createHash('sha256').update(value).digest()
  return timingSafeEqual(digest, state.digest)
}

function bearerToken(req: IncomingMessage): string | undefined {
  const header = req.headers.authorization
  if (!header) return undefined
  const match = /^Bearer\s+(.+)$/i.exec(header)
  return match?.[1]?.trim()
}

function cookieToken(req: IncomingMessage): string | undefined {
  const header = req.headers.cookie
  if (!header) return undefined
  for (const part of header.split(';')) {
    const separator = part.indexOf('=')
    if (separator < 0 || part.slice(0, separator).trim() !== DESK_AUTH_COOKIE) continue
    try {
      return decodeURIComponent(part.slice(separator + 1).trim())
    } catch {
      return undefined
    }
  }
  return undefined
}

export function isDeskAuthorized(req: IncomingMessage): boolean {
  return matches(bearerToken(req)) || matches(cookieToken(req))
}

export function setDeskSessionCookie(res: ServerResponse): void {
  res.setHeader('set-cookie', `${DESK_AUTH_COOKIE}=${encodeURIComponent(state.token)}; HttpOnly; SameSite=Strict; Max-Age=31536000; Path=/`)
}

export function deskLaunchUrl(port: number): string {
  return `http://127.0.0.1:${port}/#access_token=${encodeURIComponent(state.token)}`
}
