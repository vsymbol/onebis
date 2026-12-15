// @vitest-environment happy-dom
import { createElement } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { CopyButton } from '../../web/src/components/CopyButton.tsx'
import { LocaleProvider } from '../../web/src/lib/locale.tsx'
import { TooltipProvider } from '../../web/src/ui/Tooltip.tsx'

function copyButton(tip?: string) {
  return createElement(
    LocaleProvider,
    null,
    createElement(
      TooltipProvider,
      null,
      createElement(CopyButton, {
        disabled: false,
        idle: '复制图文',
        tip,
        onCopy: vi.fn(async () => {}),
      }),
    ),
  )
}

describe('CopyButton', () => {
  test('提示从有到无再出现时保持同一个按钮节点', () => {
    const { rerender } = render(copyButton('请先保存'))
    const button = screen.getByRole('button', { name: '复制图文' })
    rerender(copyButton(''))
    expect(screen.getByRole('button', { name: '复制图文' })).toBe(button)
    rerender(copyButton('请先保存'))
    expect(screen.getByRole('button', { name: '复制图文' })).toBe(button)
  })

  test('没有提示的按钮不增加 Tooltip 包装', () => {
    const { container } = render(copyButton())
    expect(container.querySelector('button')?.parentElement).toBe(container)
  })
})
