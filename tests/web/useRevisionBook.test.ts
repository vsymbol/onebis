// @vitest-environment happy-dom
import { createElement, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { useRevisionBook, type RevisionUi } from '../../web/src/editor/useRevisionBook.ts'
import { LocaleProvider } from '../../web/src/lib/locale.tsx'
import { readPending, resetRevisionStoreForTests, writePending } from '../../web/src/lib/revisionStore.ts'
import { fingerprintSnapshot, type Revision } from '../../src/core/revisions.ts'

const wrapper = ({ children }: { children: ReactNode }) => createElement(LocaleProvider, null, children)

function draft(snapshot: string, base: string, at = Date.now()): Revision<string> {
  return { id: 'local-draft', at, baseFingerprint: fingerprintSnapshot(base), snapshot }
}

function setup(server: string, current: string, onRestore: (value: string) => void = () => {}) {
  return renderHook(
    ({ server, current }: { server: string; current: string }): { ui: RevisionUi; markSaved: (v: string) => void } =>
      useRevisionBook<string>({ docKey: 'doc', server, current, toText: (value) => value, onRestore }),
    { wrapper, initialProps: { server, current } },
  )
}

beforeEach(() => {
  localStorage.clear()
  resetRevisionStoreForTests()
})

afterEach(() => {
  localStorage.clear()
  resetRevisionStoreForTests()
})

describe('本地草稿与版本恢复', () => {
  test('打开稿件时给出未保存草稿的恢复提示和与服务端稿的差异', async () => {
    writePending('doc', draft('本地稿', '服务端稿'))
    const restored: string[] = []
    const { result } = setup('服务端稿', '服务端稿', (value) => restored.push(value))

    await waitFor(() => expect(result.current.ui.offer).not.toBeNull())
    expect(result.current.ui.offer?.conflict).toBe(false)
    expect(result.current.ui.offer?.hunks.length).toBeGreaterThan(0)

    act(() => result.current.ui.restoreOffer())
    expect(restored).toEqual(['本地稿'])
    expect(result.current.ui.offer).toBeNull()
  })

  test('服务端稿在离开期间变过时恢复提示标为冲突', async () => {
    writePending('doc', draft('本地稿', '旧服务端稿'))
    const { result } = setup('新服务端稿', '新服务端稿')

    await waitFor(() => expect(result.current.ui.offer).not.toBeNull())
    expect(result.current.ui.offer?.conflict).toBe(true)
  })

  test('丢弃本地草稿后清掉提示和本地存储', async () => {
    writePending('doc', draft('本地稿', '服务端稿'))
    const { result } = setup('服务端稿', '服务端稿')

    await waitFor(() => expect(result.current.ui.offer).not.toBeNull())
    act(() => result.current.ui.discardOffer())
    expect(result.current.ui.offer).toBeNull()
    expect(readPending('doc')).toBeNull()
  })

  test('还没决定是否恢复就继续写时，崩溃前的稿收进版本列表再记新草稿', async () => {
    writePending('doc', draft('崩溃前的稿', '服务端稿', Date.now() - 1000))
    const { result, rerender } = setup('服务端稿', '服务端稿')

    await waitFor(() => expect(result.current.ui.offer).not.toBeNull())
    rerender({ server: '服务端稿', current: '接着写的新稿' })
    await waitFor(() => {
      expect(readPending<string>('doc')?.snapshot).toBe('接着写的新稿')
      expect(result.current.ui.offer).toBeNull()
      expect(result.current.ui.usage?.count).toBe(1)
    }, { timeout: 2500 })
  })

  test('改稿停顿后写入本地草稿，保存成功后清草稿并进入版本列表', async () => {
    const { result, rerender } = setup('v1', 'v1')
    await act(async () => {
      await Promise.resolve()
    })
    rerender({ server: 'v1', current: 'v2' })

    await waitFor(() => expect(readPending<string>('doc')?.snapshot).toBe('v2'), { timeout: 2500 })
    act(() => result.current.markSaved('v2'))
    expect(readPending('doc')).toBeNull()
    expect(result.current.ui.usage?.count).toBe(1)
  })

  test('关页时立刻写入本地草稿，不等输入停顿', async () => {
    const { rerender } = setup('v1', 'v1')
    await act(async () => {
      await Promise.resolve()
    })
    rerender({ server: 'v1', current: '关页前的稿' })

    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(readPending<string>('doc')?.snapshot).toBe('关页前的稿')
  })
})