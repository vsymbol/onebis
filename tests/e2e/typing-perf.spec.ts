import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { createStagedArticle } from '../stagedArticle.ts'
import { cleanupStagedArticle } from './stagedArticlePage.ts'

const LONG = '长文压测段落。'.repeat(460) // ≈3220 字，分 4 段
const SAMPLES = 3
/** Core Web Vitals 对 INP 的“良好”阈值；单场景取 3 次采样的中位数，按 Lighthouse CI 的多次运行口径判定。 */
const INP_GOOD_MS = 200
const WARMUP_MS = 500

type TypingSample = {
  durationMs: number
  keyDowns: number
  eventEntries: number
  interactions: number
  inpMs: number
  p75Ms: number
  maxMs: number
  longFrames: number
  maxBlockingMs: number
  forcedStyleAndLayoutMs: number
  topScripts: string[]
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

async function setupSample(page: Page, fixtureId: string, position: 'top' | 'middle') {
  await page.goto(`/wechat/articles/${fixtureId}`)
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
  // 先等点击、聚焦和首次排版结束再记录，这里只测连续输入本身。
  await page.waitForTimeout(WARMUP_MS)
}

async function measureTyping(page: Page, sample: number): Promise<TypingSample> {
  await page.evaluate(() => {
    type EventSample = { name: string; duration: number; startTime: number; interactionId: number }
    type LoafSample = { startTime: number; blockingDuration: number; forced: number; scripts: { duration: number; forced: number; invoker: string }[] }
    const state = window as unknown as {
      __typingStartedAt: number
      __lastInputAt: number
      __keyDowns: number
      __eventSamples: EventSample[]
      __loafSamples: LoafSample[]
      __typingObservers: PerformanceObserver[]
    }
    state.__typingStartedAt = performance.now()
    state.__lastInputAt = state.__typingStartedAt
    state.__keyDowns = 0
    state.__eventSamples = []
    state.__loafSamples = []
    const observers: PerformanceObserver[] = []
    const events = new PerformanceObserver((list) => {
      for (const raw of list.getEntries()) {
        const entry = raw as PerformanceEntry & { interactionId?: number }
        if (!entry.interactionId) continue
        state.__eventSamples.push({
          name: entry.name,
          duration: entry.duration,
          startTime: entry.startTime,
          interactionId: entry.interactionId,
        })
      }
    })
    events.observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit)
    observers.push(events)
    if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
      const loaf = new PerformanceObserver((list) => {
        for (const raw of list.getEntries()) {
          const entry = raw as PerformanceEntry & {
            blockingDuration?: number
            scripts?: { duration?: number; forcedStyleAndLayoutDuration?: number; invoker?: string; sourceFunctionName?: string; sourceURL?: string }[]
          }
          const scripts = (entry.scripts ?? []).map((script) => ({
            duration: script.duration ?? 0,
            forced: script.forcedStyleAndLayoutDuration ?? 0,
            invoker: script.invoker || script.sourceFunctionName || script.sourceURL || 'unknown',
          }))
          state.__loafSamples.push({
            startTime: entry.startTime,
            blockingDuration: entry.blockingDuration ?? 0,
            forced: scripts.reduce((sum, script) => sum + script.forced, 0),
            scripts,
          })
        }
      })
      loaf.observe({ type: 'long-animation-frame', buffered: true } as PerformanceObserverInit)
      observers.push(loaf)
    }
    state.__typingObservers = observers
    document.addEventListener('keydown', () => { state.__keyDowns += 1 }, true)
    document.addEventListener('input', () => { state.__lastInputAt = performance.now() }, true)
  })
  // 用 ASCII 字母走真实的 keydown/input 路径；中文会被 Playwright 以 Input.insertText 注入，
  // 不产生键盘交互，Event Timing 也就没有 interactionId 可算。
  for (let i = 0; i < 120; i += 1) await page.keyboard.type('abcdefg', { delay: 25 })
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await page.waitForTimeout(100)
  return page.evaluate((sampleIndex) => {
    type EventSample = { name: string; duration: number; startTime: number; interactionId: number }
    type LoafSample = { startTime: number; blockingDuration: number; forced: number; scripts: { duration: number; forced: number; invoker: string }[] }
    const state = window as unknown as {
      __typingStartedAt: number
      __lastInputAt: number
      __keyDowns: number
      __eventSamples: EventSample[]
      __loafSamples: LoafSample[]
      __typingObservers: PerformanceObserver[]
    }
    for (const observer of state.__typingObservers ?? []) {
      for (const entry of observer.takeRecords()) {
        if (entry.entryType === 'event') {
          const typed = entry as PerformanceEntry & { interactionId?: number }
          if (typed.interactionId) state.__eventSamples.push({ name: typed.name, duration: typed.duration, startTime: typed.startTime, interactionId: typed.interactionId })
        }
      }
      observer.disconnect()
    }
    const events = state.__eventSamples.filter((entry) => entry.startTime >= state.__typingStartedAt && entry.startTime <= state.__lastInputAt)
    const perInteraction = new Map<number, number>()
    for (const entry of events) perInteraction.set(entry.interactionId, Math.max(perInteraction.get(entry.interactionId) ?? 0, entry.duration))
    const durations = [...perInteraction.values()].sort((a, b) => a - b)
    const p98 = durations.length === 0 ? 0 : durations[Math.max(0, Math.ceil(0.98 * durations.length) - 1)]
    const p75 = durations.length === 0 ? 0 : durations[Math.max(0, Math.ceil(0.75 * durations.length) - 1)]
    const loaf = state.__loafSamples.filter((entry) => entry.startTime >= state.__typingStartedAt && entry.startTime <= state.__lastInputAt)
    const scriptTotals = new Map<string, number>()
    for (const frame of loaf) {
      for (const script of frame.scripts) scriptTotals.set(script.invoker, (scriptTotals.get(script.invoker) ?? 0) + script.duration)
    }
    const topScripts = [...scriptTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([invoker, ms]) => `${invoker}:${Math.round(ms)}ms`)
    return {
      sample: sampleIndex,
      durationMs: Math.round(state.__lastInputAt - state.__typingStartedAt),
      keyDowns: state.__keyDowns,
      eventEntries: events.length,
      interactions: durations.length,
      inpMs: p98,
      p75Ms: p75,
      maxMs: durations[durations.length - 1] ?? 0,
      longFrames: loaf.length,
      maxBlockingMs: Math.round(Math.max(0, ...loaf.map((frame) => frame.blockingDuration))),
      forcedStyleAndLayoutMs: Math.round(loaf.reduce((sum, frame) => sum + frame.forced, 0)),
      topScripts,
    }
  }, sample)
}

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
    const samples: TypingSample[] = []
    for (let sample = 0; sample < SAMPLES; sample += 1) {
      await setupSample(page, fixture.id, position)
      samples.push(await measureTyping(page, sample))
    }
    for (const sample of samples) console.log('TYPING_INP', position, JSON.stringify(sample))
    expect(Math.min(...samples.map((sample) => sample.keyDowns)), '应完成连续键入').toBeGreaterThan(500)
    // durationThreshold 为 16ms，低于阈值的极快交互不会上报；只要求观察器确实收到过键盘交互，避免用 0 条数据假通过。
    expect(samples.some((sample) => sample.eventEntries > 0), 'Event Timing 应记录到键盘交互').toBe(true)
    const medianInp = median(samples.map((sample) => sample.inpMs))
    console.log('TYPING_INP_MEDIAN', position, medianInp)
    expect(
      medianInp,
      `${position} 场景连续输入 INP 中位数应不超过 ${INP_GOOD_MS}ms：${JSON.stringify(samples.map((sample) => sample.inpMs))}`,
    ).toBeLessThanOrEqual(INP_GOOD_MS)
  } finally {
    await cleanupStagedArticle(page, fixture)
  }
}

test('3000 字长文连续输入达到 INP 良好标准', async ({ page }) => {
  test.setTimeout(360_000)
  await checkTypingPerformance(page, 'top')
})

test('长文中段连续输入达到 INP 良好标准', async ({ page }) => {
  test.setTimeout(360_000)
  await checkTypingPerformance(page, 'middle')
})
