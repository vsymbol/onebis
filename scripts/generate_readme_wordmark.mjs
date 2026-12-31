#!/usr/bin/env node
/**
 * 从真实的 Wordmark 组件与主题令牌生成 README 顶部的浅色、深色文字标 PNG。
 * 用法：npm run wordmark:readme / npm run check:wordmark:readme
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const ROOT = path.resolve(import.meta.dirname, '..')
const ARTBOARD = '.wordmark-export'
const PADDING = 24
const OUTPUTS = [
  { colorScheme: 'light', relative: 'docs/media/onebis-wordmark.png' },
  { colorScheme: 'dark', relative: 'docs/media/onebis-wordmark-dark.png' },
]
const CHECK = process.argv.includes('--check')
const outputRoot = CHECK ? mkdtempSync(path.join(tmpdir(), 'onebis-wordmark-')) : ROOT

async function samePixels(page, committedFile, generatedFile) {
  const committed = readFileSync(committedFile).toString('base64')
  const generated = readFileSync(generatedFile).toString('base64')
  return page.evaluate(async ({ committed, generated }) => {
    const load = async (base64) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      return {
        width: canvas.width,
        height: canvas.height,
        pixels: context.getImageData(0, 0, canvas.width, canvas.height).data,
      }
    }
    const left = await load(committed)
    const right = await load(generated)
    if (left.width !== right.width || left.height !== right.height) {
      return `尺寸不一致：${left.width}x${left.height} != ${right.width}x${right.height}`
    }
    for (let index = 0; index < left.pixels.length; index++) {
      if (left.pixels[index] !== right.pixels[index]) return `第 ${index} 个通道像素不一致`
    }
    return ''
  }, { committed, generated })
}

async function trimAndPad(page, png, padding) {
  const source = png.toString('base64')
  const dataUrl = await page.evaluate(async ({ source, padding }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${source}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    let left = canvas.width
    let top = canvas.height
    let right = 0
    let bottom = 0
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        if (pixels[(y * canvas.width + x) * 4 + 3] === 0) continue
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x + 1)
        bottom = Math.max(bottom, y + 1)
      }
    }
    const output = document.createElement('canvas')
    output.width = right - left + padding * 2
    output.height = bottom - top + padding * 2
    output.getContext('2d').drawImage(canvas, left, top, right - left, bottom - top, padding, padding, right - left, bottom - top)
    return output.toDataURL('image/png')
  }, { source, padding })
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
}

async function render(serverUrl, browser) {
  const context = await browser.newContext({
    viewport: { width: 600, height: 200 },
    deviceScaleFactor: 4,
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  try {
    await page.goto(new URL('wordmark.html', serverUrl).href, { waitUntil: 'load' })
    await page.locator(`${ARTBOARD} .wordmark`).waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForFunction(
      (selector) => getComputedStyle(document.querySelector(selector)).fontSize === '72px',
      `${ARTBOARD} .wordmark`,
    )

    for (const output of OUTPUTS) {
      await page.evaluate((colorScheme) => {
        const meta = document.querySelector('meta[name="color-scheme"]')
        meta.content = colorScheme
      }, output.colorScheme)
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const target = path.join(outputRoot, output.relative)
      mkdirSync(path.dirname(target), { recursive: true })
      const raw = await page.locator(ARTBOARD).screenshot({ omitBackground: true })
      writeFileSync(target, await trimAndPad(page, raw, PADDING))
    }
  } finally {
    await context.close()
  }
}

let server
let browser
try {
  server = await createServer({
    configFile: path.join(ROOT, 'web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  })
  await server.listen()
  const serverUrl = server.resolvedUrls?.local?.[0]
  if (!serverUrl) throw new Error('Vite 没有返回本地地址')

  browser = await chromium.launch()
  await render(serverUrl, browser)

  if (CHECK) {
    const compareContext = await browser.newContext()
    const comparePage = await compareContext.newPage()
    const problems = []
    try {
      for (const output of OUTPUTS) {
        const mismatch = await samePixels(
          comparePage,
          path.join(ROOT, output.relative),
          path.join(outputRoot, output.relative),
        )
        if (mismatch) problems.push(`${output.relative}：${mismatch}`)
      }
    } finally {
      await compareContext.close()
    }
    if (problems.length > 0) {
      console.error('README 文字标未与 Wordmark 组件及主题令牌同步：')
      console.error(problems.join('\n'))
      console.error('运行 npm run wordmark:readme 后提交生成结果。')
      process.exitCode = 1
    } else {
      console.log('README 文字标与 Wordmark 组件及主题令牌一致。')
    }
  } else {
    console.log('已从 Wordmark 组件与主题令牌生成 README 浅色、深色文字标。')
  }
} finally {
  await browser?.close()
  await server?.close()
  if (CHECK) rmSync(outputRoot, { recursive: true, force: true })
}