// @vitest-environment happy-dom
import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { StatusBadge } from '../../web/src/components/StatusBadge.tsx'
import { renderWithProviders } from './helpers/render.tsx'

test('目录栏状态签按阶段显示图标，读屏名称给出阶段名', () => {
  const { container } = renderWithProviders(
    <>
      <StatusBadge status="draft" />
      <StatusBadge status="review" />
      <StatusBadge status="published" />
    </>,
  )
  const badges = [...container.querySelectorAll('.status-badge')]
  expect(badges.map((badge) => badge.getAttribute('aria-label'))).toEqual(['起草', '审校', '发布'])
  for (const badge of badges) {
    expect(badge.getAttribute('role')).toBe('img')
    expect(badge.querySelector('svg')).not.toBeNull()
    expect(badge.textContent).toBe('')
  }
  expect(screen.getByRole('img', { name: '审校' }).classList.contains('status-badge-review')).toBe(true)
})

test('showLabel 的状态签在图标后保留可见阶段名', () => {
  renderWithProviders(<StatusBadge status="published" showLabel />)
  const badge = screen.getByText('发布').closest('.status-badge')
  expect(badge).not.toBeNull()
  expect(badge?.querySelector('svg')).not.toBeNull()
  expect(badge?.getAttribute('role')).toBeNull()
})
