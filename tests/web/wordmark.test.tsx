import { createElement } from 'react'
import { render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { Wordmark } from '../../web/src/components/Wordmark.tsx'

const studioRoot = path.resolve(import.meta.dirname, '../..')

describe('Wordmark', () => {
  test('六字母小写 onebis，后半 bis 用强调色', () => {
    const { container } = render(createElement(Wordmark, { className: 'desk-sidebar-wordmark' }))
    const wordmark = container.querySelector('.wordmark')
    expect(wordmark).not.toBeNull()
    expect(wordmark?.classList.contains('desk-sidebar-wordmark')).toBe(true)
    const letters = [...container.querySelectorAll('.wordmark-letter')]
    expect(letters.map((letter) => letter.textContent).join('')).toBe('onebis')
    expect(letters.filter((letter) => letter.classList.contains('is-accent')).map((letter) => letter.textContent).join('')).toBe('bis')
    expect(container.querySelectorAll('.launch-letter')).toHaveLength(0)
  })

  test('启动幕逐字动画复用同一文字标', () => {
    const { container } = render(createElement(Wordmark, { className: 'launch-word', animated: true }))
    const letters = [...container.querySelectorAll('.wordmark-letter')]
    expect(letters.map((letter) => letter.textContent).join('')).toBe('onebis')
    expect(letters.every((letter) => letter.classList.contains('launch-letter'))).toBe(true)
    expect(letters.map((letter) => (letter as HTMLElement).style.getPropertyValue('--i'))).toEqual(['0', '1', '2', '3', '4', '5'])
  })

  test('平台栏品牌行同时提供文字标与收起态图标，README 使用同一文字标并覆盖深色模式', () => {
    const sidebar = readFileSync(path.join(studioRoot, 'web/src/components/Sidebar.tsx'), 'utf8')
    expect(sidebar).toMatch(/desk-sidebar-brand-link[\s\S]{0,240}desk-sidebar-logo[\s\S]{0,160}<Wordmark className="desk-sidebar-wordmark" \/>/)
    expect(sidebar).toContain('src="/app-icon.png"')
    expect(sidebar).not.toContain('{copy.appTitle}</span>')
    for (const file of ['README.md', 'README.en.md']) {
      const readme = readFileSync(path.join(studioRoot, file), 'utf8')
      expect(readme).toContain('docs/media/onebis-wordmark.png')
      expect(readme).toContain('docs/media/onebis-wordmark-dark.png')
      expect(readme).toContain('prefers-color-scheme: dark')
    }
    for (const file of ['onebis-wordmark.png', 'onebis-wordmark-dark.png']) {
      const png = readFileSync(path.join(studioRoot, 'docs/media', file))
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([838, 264])
      expect(png[25]).toBe(6)
    }
  })

  test('README 文字标通过标准命令从真实 Wordmark 组件生成并校验', () => {
    const pkg = JSON.parse(readFileSync(path.join(studioRoot, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
    }
    expect(pkg.scripts['wordmark:readme']).toBe('node scripts/generate_readme_wordmark.mjs')
    expect(pkg.scripts['check:wordmark:readme']).toBe('node scripts/generate_readme_wordmark.mjs --check')
    const page = readFileSync(path.join(studioRoot, 'web/wordmark.html'), 'utf8')
    expect(page).toContain("import { Wordmark } from '/src/components/Wordmark.tsx'")
    expect(page).toContain("import '/src/styles/theme.css'")
  })
})