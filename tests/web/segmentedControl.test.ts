// @vitest-environment happy-dom
import { createElement } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { SegmentedControl } from '../../web/src/ui/SegmentedControl'

const options = [
  { value: 'all', label: '全部', count: 3 },
  { value: 'local', label: '本机', count: 2 },
  { value: 'remote', label: '外部', count: 0 },
]

describe('SegmentedControl', () => {
  test('满宽分段保留计数、aria-controls 与统一皮肤', () => {
    const onChange = vi.fn()
    const { container } = render(
      createElement(SegmentedControl, {
        label: '按来源筛选',
        value: 'all',
        onValueChange: onChange,
        options,
        fullWidth: true,
        controlsId: 'result-list',
      }),
    )

    expect(screen.getByRole('group', { name: '按来源筛选' })).toBeTruthy()
    const buttons = screen.getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual(['全部3', '本机2', '外部0'])
    expect(buttons[0]?.getAttribute('aria-pressed')).toBe('true')
    expect(buttons[1]?.getAttribute('aria-controls')).toBe('result-list')
    expect(container.firstElementChild?.className).toContain('seg')
    expect(container.firstElementChild?.className).toContain('seg--fill')
    expect(container.querySelector('[role="group"]')?.className).toBe('seg__group')
    expect(buttons.every((button) => button.className === 'seg__item')).toBe(true)

    fireEvent.click(buttons[1]!)
    expect(onChange).toHaveBeenCalledWith('local')
  })

  test('行内分段不铺满父级', () => {
    const { container } = render(
      createElement(SegmentedControl, {
        label: '主题',
        value: 'light',
        onValueChange: () => {},
        options: [
          { value: 'light', label: '浅色' },
          { value: 'dark', label: '深色' },
        ],
      }),
    )

    const root = container.firstElementChild
    expect(root?.className).toContain('seg--inline')
    expect(root?.className).not.toContain('seg--fill')
  })
})
