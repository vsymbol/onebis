// @vitest-environment happy-dom
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { SspaiCopyDialog } from '../../web/src/components/SspaiCopyDialog.tsx'
import { renderWithProviders } from './helpers/render.tsx'

function handlers() {
  return { onConfirm: vi.fn(), onRetry: vi.fn(), onCopyPlaceholder: vi.fn(), onClose: vi.fn() }
}

test('确认态点开始或取消分别触发对应动作', async () => {
  const user = userEvent.setup()
  const first = handlers()
  const view = renderWithProviders(<SspaiCopyDialog state={{ phase: 'confirm', total: 3, done: 0 }} {...first} />)
  const dialog = await screen.findByRole('dialog', { name: '传输配图并复制全文' })
  expect(dialog.textContent).toContain('将把 3 张配图先传到少数派，再把全文复制到剪贴板')
  await user.click(screen.getByRole('button', { name: '取消' }))
  expect(first.onClose).toHaveBeenCalledTimes(1)
  expect(first.onConfirm).not.toHaveBeenCalled()
  view.unmount()

  const second = handlers()
  renderWithProviders(<SspaiCopyDialog state={{ phase: 'confirm', total: 3, done: 0 }} {...second} />)
  await user.click(await screen.findByRole('button', { name: '开始传输' }))
  expect(second.onConfirm).toHaveBeenCalledTimes(1)
})

test('传输中显示进度且不能用 Esc 关闭；完成与失败态给出下一步动作', async () => {
  const user = userEvent.setup()
  const running = handlers()
  const view = renderWithProviders(<SspaiCopyDialog state={{ phase: 'transferring', total: 4, done: 1 }} {...running} />)
  await screen.findByRole('dialog', { name: '正在传输配图' })
  const bar = screen.getByRole('progressbar', { name: '正在传输配图' })
  expect(bar.getAttribute('aria-valuenow')).toBe('1')
  expect(bar.getAttribute('aria-valuemax')).toBe('4')
  expect(bar.firstElementChild?.getAttribute('style')).toContain('width: 25%')
  await user.keyboard('{Escape}')
  expect(running.onClose).not.toHaveBeenCalled()
  view.unmount()

  const done = handlers()
  const doneView = renderWithProviders(<SspaiCopyDialog state={{ phase: 'done', total: 4, done: 4 }} {...done} />)
  expect((await screen.findByRole('dialog', { name: '传输完成' })).textContent).toContain('已上传 4 张配图，全文已复制')
  await user.click(screen.getByRole('button', { name: '完成' }))
  expect(done.onClose).toHaveBeenCalledTimes(1)
  doneView.unmount()

  const failed = handlers()
  const failedView = renderWithProviders(
    <SspaiCopyDialog state={{ phase: 'error', total: 4, done: 2, error: '少数派配图上传失败' }} {...failed} />,
  )
  const errorDialog = await screen.findByRole('dialog', { name: '传输未完成' })
  expect(errorDialog.textContent).toContain('少数派配图上传失败')
  expect(errorDialog.textContent).toContain('配图没有全部上传，全文尚未复制')
  await user.click(screen.getByRole('button', { name: '复制占位版' }))
  await user.click(screen.getByRole('button', { name: '重试' }))
  await user.click(screen.getByRole('button', { name: '关闭' }))
  expect(failed.onCopyPlaceholder).toHaveBeenCalledTimes(1)
  expect(failed.onRetry).toHaveBeenCalledTimes(1)
  expect(failed.onClose).toHaveBeenCalledTimes(1)
  failedView.unmount()

  const copying = handlers()
  const copyingView = renderWithProviders(<SspaiCopyDialog state={{ phase: 'transferring', total: 2, done: 2 }} {...copying} />)
  expect((await screen.findByRole('dialog', { name: '正在传输配图' })).textContent).toContain('正在复制全文…')
  copyingView.unmount()

  const copyFailed = handlers()
  renderWithProviders(
    <SspaiCopyDialog state={{ phase: 'error', total: 2, done: 2, error: '剪贴板写入失败' }} {...copyFailed} />,
  )
  const copyFailedDialog = await screen.findByRole('dialog', { name: '传输未完成' })
  expect(copyFailedDialog.textContent).toContain('剪贴板写入失败')
  expect(copyFailedDialog.textContent).toContain('配图已上传，全文尚未复制到剪贴板')
  expect(copyFailedDialog.textContent).not.toContain('配图没有全部上传')
})
