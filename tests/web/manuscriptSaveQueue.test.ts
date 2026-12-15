// @vitest-environment happy-dom

import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../web/src/lib/http.ts'
import { useManuscriptSave } from '../../web/src/editor/useManuscriptSave.ts'

type Patch = { title: string }
type Result = { revision: string; updatedAt: string }

function result(revision: string): Result {
  return { revision, updatedAt: '2026-12-04T00:00:00.000Z' }
}

function setup(overrides: {
  send: (patch: Patch, revision: string) => Promise<Result>
  onRemote?: (next: Result, allowAutoMerge: boolean) => 'merged' | 'conflict'
  buildCurrent?: () => { patch: Patch } | null
}) {
  const current = { title: '本地标题' }
  const buildCurrent = vi.fn(() => ({ patch: { ...current } }))
  const remote = vi.fn((next: Result) => {
    current.title = `合并自 ${next.revision}`
    return 'merged' as const
  })
  const hook = renderHook(() => useManuscriptSave<Patch, Result>({
    revision: 'r0',
    send: overrides.send,
    buildCurrent: overrides.buildCurrent ?? buildCurrent,
    reload: async () => result('r1'),
    onRemote: overrides.onRemote ?? remote,
  }))
  return { ...hook, current, buildCurrent, remote }
}

describe('稿件保存队列', () => {
  it('请求期间产生的新编辑不会并入正在发送的补丁，而会另排一次保存', async () => {
    let release!: (value: Result) => void
    const first = new Promise<Result>((resolve) => { release = resolve })
    const send = vi.fn()
      .mockReturnValueOnce(first)
      .mockImplementation(async (_patch, revision) => result(`${revision}-next`))
    const { result: state } = setup({ send })

    let saved: Promise<boolean>
    act(() => { saved = state.current.saveNow() })
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    act(() => { void state.current.saveNow() })
    await act(async () => release(result('r1')))

    await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    await act(async () => { await saved! })
    expect(send.mock.calls.map(([, revision]) => revision)).toEqual(['r0', 'r1'])
  })

  it('409 后自动合并，并按新修订号重试当前草稿', async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new ApiError('冲突', 409, 'r1'))
      .mockResolvedValueOnce(result('r2'))
    const { result: state, remote, current } = setup({ send })

    await act(async () => { await state.current.saveNow() })

    expect(remote).toHaveBeenCalledWith(result('r1'), true)
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1][1]).toBe('r1')
    expect(current.title).toBe('合并自 r1')
  })

  it('阶段操作失败后，正文保存不会抢先重试它；点击重试才重放', async () => {
    const send = vi.fn(async () => result('draft'))
    const stage = vi.fn()
      .mockRejectedValueOnce(new Error('stage failed'))
      .mockResolvedValueOnce(result('stage'))
    const { result: state } = setup({ send })

    let staged: Promise<boolean>
    act(() => { staged = state.current.saveAndStage(stage) })
    await waitFor(() => expect(stage).toHaveBeenCalledTimes(1))

    await act(async () => { await state.current.saveNow() })
    expect(send).toHaveBeenCalledTimes(2)
    expect(stage).toHaveBeenCalledTimes(1)

    act(() => {
      state.current.retry()
      state.current.retry()
    })
    await waitFor(() => expect(stage).toHaveBeenCalledTimes(2), { timeout: 3000 })
    await act(async () => { await staged! })
    expect(stage).toHaveBeenCalledTimes(2)
  })

  it.each(['自动合并', '保留我的'] as const)('阶段操作遇到 409 并选择%s后，先保存当前正文再重试阶段操作', async (choice) => {
    const send = vi.fn()
      .mockResolvedValueOnce(result('r0'))
      .mockResolvedValueOnce(result('r2'))
      .mockResolvedValueOnce(result('r4'))
    const stage = vi.fn()
      .mockRejectedValueOnce(new ApiError('冲突', 409, 'r1'))
      .mockResolvedValueOnce(result('r3'))
    const onRemote = choice === '保留我的' ? vi.fn(() => 'conflict' as const) : undefined
    const buildCurrent = vi.fn()
      .mockReturnValueOnce({ patch: { title: '本地标题' } })
      .mockReturnValueOnce({ patch: { title: '合并后的标题' } })
      .mockReturnValue(null)
    const { result: state, remote } = setup({ send, onRemote, buildCurrent })

    let staged: Promise<boolean>
    act(() => { staged = state.current.saveAndStage(stage) })

    if (choice === '保留我的') {
      await waitFor(() => expect(onRemote).toHaveBeenCalledWith(result('r1'), true))
      expect(stage).toHaveBeenCalledTimes(1)
      act(() => state.current.resolveConflict('r1', true))
    }

    await act(async () => { await staged! })
    expect(send).toHaveBeenCalledTimes(2)
    expect(stage).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1][1]).toBe('r1')
    expect(stage.mock.calls[1][0]).toBe('r2')
    expect(send.mock.invocationCallOrder[1]).toBeLessThan(stage.mock.invocationCallOrder[1])
    if (choice === '自动合并') expect(remote).toHaveBeenCalledWith(result('r1'), true)
  })

  it('409 后补存正文失败会保留阶段操作，重试时仍先保存正文', async () => {
    const send = vi.fn()
      .mockResolvedValueOnce(result('r0'))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(result('r2'))
    const stage = vi.fn()
      .mockRejectedValueOnce(new ApiError('冲突', 409, 'r1'))
      .mockResolvedValueOnce(result('r3'))
    const buildCurrent = vi.fn()
      .mockReturnValueOnce({ patch: { title: '初始标题' } })
      .mockReturnValueOnce({ patch: { title: '合并后的标题' } })
      .mockReturnValueOnce({ patch: { title: '合并后的标题' } })
      .mockReturnValue(null)
    const { result: state } = setup({ send, buildCurrent })

    let staged: Promise<boolean>
    act(() => { staged = state.current.saveAndStage(stage) })
    await act(async () => { expect(await staged!).toBe(false) })
    expect(send).toHaveBeenCalledTimes(2)
    expect(stage).toHaveBeenCalledTimes(1)

    act(() => state.current.retry())
    await waitFor(() => expect(stage).toHaveBeenCalledTimes(2))
    expect(send).toHaveBeenCalledTimes(3)
    expect(send.mock.calls[2][1]).toBe('r1')
    expect(stage.mock.calls[1][0]).toBe('r2')
    expect(send.mock.invocationCallOrder[2]).toBeLessThan(stage.mock.invocationCallOrder[1])
  })

  it('首次保存当前正文失败时，阶段操作仍可从重试入口继续', async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(result('draft'))
      .mockResolvedValueOnce(result('final'))
    const stage = vi.fn().mockResolvedValueOnce(result('stage'))
    const buildCurrent = vi.fn()
      .mockReturnValueOnce({ patch: { title: '未保存标题' } })
      .mockReturnValueOnce({ patch: { title: '未保存标题' } })
      .mockReturnValue(null)
    const { result: state } = setup({ send, buildCurrent })

    let staged: Promise<boolean>
    act(() => { staged = state.current.saveAndStage(stage) })
    await act(async () => { expect(await staged!).toBe(false) })
    expect(stage).not.toHaveBeenCalled()

    act(() => state.current.retry())
    await waitFor(() => expect(stage).toHaveBeenCalledTimes(1))
    expect(send).toHaveBeenCalledTimes(2)
    expect(stage.mock.calls[0][0]).toBe('draft')
  })

  it('载入远端会取消基于旧版本的等待操作，并解除冲突', async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new ApiError('冲突', 409, 'r1'))
      .mockResolvedValueOnce(result('r2'))
    const onRemote = vi.fn(() => 'conflict' as const)
    const { result: state } = setup({ send, onRemote })

    let saved = false
    act(() => { void state.current.saveNow().then((value) => { saved = value }) })
    await waitFor(() => expect(onRemote).toHaveBeenCalledWith(result('r1'), true))

    act(() => state.current.acceptRemote('r1'))
    await waitFor(() => expect(saved).toBe(false))
    expect(send).toHaveBeenCalledTimes(1)
  })
})
