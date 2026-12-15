import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { activeClients, recordClient } from '../../src/mcpClients.ts'
import { hostForClientName, MCP_HOSTS } from '../../src/mcpHosts.ts'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

test('recordClient maps known client names to host buckets and stores version', () => {
  recordClient({ name: 'Trae', version: '1.2.3' })
  recordClient({ name: 'claude-code', version: null })
  recordClient({ name: 'Cursor', version: '0.45' })
  recordClient({ name: 'CodeBuddy CN', version: '1.106.1' })
  recordClient({ name: 'CodeBuddy CLI', version: '2.188.1' })
  recordClient({ name: 'Qoder CLI', version: '1.0.0' })
  const clients = activeClients()
  expect(clients.find((c) => c.name === 'Trae')?.host).toBe('trae')
  expect(clients.find((c) => c.name === 'Trae')?.version).toBe('1.2.3')
  expect(clients.find((c) => c.name === 'claude-code')?.host).toBe('claude-code')
  expect(clients.find((c) => c.name === 'Cursor')?.host).toBe('cursor')
  expect(clients.find((c) => c.name === 'CodeBuddy CN')?.host).toBe('codebuddy')
  expect(clients.find((c) => c.name === 'CodeBuddy CLI')?.host).toBe('codebuddy-cli')
  expect(clients.find((c) => c.name === 'Qoder CLI')?.host).toBe('qoder-cli')
})

test('每个有识别规则的宿主都能从客户端名称映射到同一清单', () => {
  for (const host of MCP_HOSTS) {
    for (const match of host.clientMatch) {
      expect(hostForClientName(match)).toBe(host.id)
    }
  }
  expect(hostForClientName('onebis-doctor')).toBe('other')
})

test('recordClient buckets unrecognized names as other and refreshes lastSeen', () => {
  recordClient({ name: 'some-random-client', version: '1' })
  const client = activeClients().find((c) => c.name === 'some-random-client')
  expect(client?.host).toBe('other')
  expect(client?.lastSeen).toBe(Date.now())
})

test('recordClient ignores empty or malformed clientInfo', () => {
  recordClient({ name: '', version: '1' })
  recordClient({ name: '   ', version: '1' })
  recordClient(null)
  recordClient('not-an-object')
  expect(activeClients().some((c) => !c.name)).toBe(false)
})

test('activeClients drops entries older than the 60 second active window', () => {
  recordClient({ name: 'about-to-expire', version: '1' })
  expect(activeClients().some((c) => c.name === 'about-to-expire')).toBe(true)
  vi.advanceTimersByTime(61_000)
  expect(activeClients().some((c) => c.name === 'about-to-expire')).toBe(false)
})
