import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'

const LONG = '长文压测段落。'.repeat(460) // ≈3220 字，分 4 段

async function checkTypingPerformance(page: Page, position: 'top' | 'middle') {
  const fixture = createStagedArticle('_studio-typing-e2e')
  writeFileSync(
    fixture.sourcePath,
    `${JSON.stringify({
      id: fixture.id,
      title: '压测稿',
      status: 'draft',
      cover: { art: 'cover.png' },
      blocks: [0, 1, 2, 3].map((i) => ({ type: 'paragraph', text: `${i}${LONG}` })),
    })}\n`,
  )
  try {
    await page.goto(`/wechat/articles/${fixture.id}`)
    const field = page.locator('[data-edit="3"]').last()
    await expect(field).toBeVisible()
    if (position === 'middle') {
      await page.evaluate(() => {
        const scroller = document.querySelector('.ship-scroll')
        const input = document.querySelector('[data-edit="3"]')
        if (!(scroller instanceof HTMLElement) || !(input instanceof HTMLElement)) return
        const viewport = scroller.getBoundingClientRect()
        const box = input.getBoundingClientRect()
        scroller.scrollTop += box.top - viewport.top - (scroller.clientHeight - 120)
      })
    }
    await field.click(position === 'middle' ? { position: { x: 24, y: 24 } } : undefined)
    if (position === 'middle') {
      expect(await page.evaluate(() => {
        const activeCard = document.activeElement?.closest('.body-card')
        const scroller = document.querySelector('.ship-scroll')
        if (!(scroller instanceof HTMLElement)) return false
        const top = scroller.getBoundingClientRect().top
        const topCard = [...scroller.querySelectorAll<HTMLElement>('.body-card')].find((card) => {
          const box = card.getBoundingClientRect()
          return box.bottom > top + 1 && box.top <= top + 1
        })
        return Boolean(activeCard && topCard && activeCard !== topCard)
      }), '中段场景应让顶部卡片与正在输入的卡片不同').toBe(true)
    }
    // 先等点击、聚焦和首次排版结束，再记录长任务；这里只测连续输入，不把首屏渲染算进去。
    await page.waitForTimeout(500)
    await page.evaluate(() => {
      const state = window as unknown as {
        __typingTasks: { start: number; duration: number }[]
        __typingStartedAt: number
        __lastInputAt: number
      }
      state.__typingTasks = []
      state.__typingStartedAt = performance.now()
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) state.__typingTasks.push({ start: entry.startTime, duration: entry.duration })
      }).observe({ entryTypes: ['longtask'] })
      document.addEventListener('input', () => {
        state.__lastInputAt = performance.now()
      }, true)
    })
    for (let i = 0; i < 120; i += 1) await page.keyboard.type('连续输入压测。', { delay: 25 })
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    // 只保留与连续输入区间重叠的任务；键入结束后的自动保存不算连续输入。
    const tasks = await page.evaluate(() => {
      const state = window as unknown as {
        __typingTasks: { start: number; duration: number }[]
        __typingStartedAt: number
        __lastInputAt: number
      }
      return state.__typingTasks
        .filter((task) => task.start + task.duration > state.__typingStartedAt && task.start <= state.__lastInputAt)
        .map((task) => task.duration)
    })
    console.log('LONGTASKS', position, JSON.stringify(tasks))
    expect(tasks.filter((ms) => ms > 50), '不应出现超过 50ms 的长任务').toEqual([])
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
}

test('3000 字长文连续输入无长任务', async ({ page }) => {
  await checkTypingPerformance(page, 'top')
})

test('长文中段连续输入无长任务', async ({ page }) => {
  await checkTypingPerformance(page, 'middle')
})
