/**
 * 抖音教育片逐镜头分镜静帧：竖屏 1080×1920，深色底、浅色大字。
 * 渲染机制（版式 CSS、页面组装、Playwright 截图）留引擎；
 * 静帧输出目录由 src/paths.ts 的 DOUYIN_FILM_STILLS_DIR 给出。
 * 用法（onebis 目录）：npx tsx scripts/film-stills.ts edu-03
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { DOUYIN_FILMS_DIR, DOUYIN_FILM_STILLS_DIR } from '../src/paths.ts'

type Board = {
  id: string
  portrait?: boolean
  lines?: string[]
  sub?: string
  left?: string[]
  right?: string[]
  bubble?: string[]
  card?: string[]
  quote?: string[]
  eyebrow?: string
  who?: string
  badge?: string
  caption?: string
}

const CSS = `
  * { box-sizing: border-box; margin: 0; }
  html, body {
    width: 1080px;
    height: 1920px;
    overflow: hidden;
    background: #111;
    color: #f4f1ea;
    font-family: "Hiragino Sans GB", "PingFang SC", "Noto Sans SC", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body {
    padding: 248px 72px 460px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .line { display: block; }
`

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}

/** 卡片正文用 **加粗** 标重点，渲染成 <mark>。 */
function cardLine(text: string): string {
  const html = esc(text).replace(/\*\*([^*]+)\*\*/g, '<mark>$1</mark>')
  return `<span class="line">${html}</span>`
}

function lines(parts: string[]): string {
  return parts.map((part) => `<span class="line">${esc(part)}</span>`).join('')
}

function page(extra: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="zh-Hans">
<head>
<meta charset="utf-8" />
<style>${CSS}${extra}</style>
</head>
<body>${body}</body>
</html>`
}

/** 各片子的镜头版式；文案由 boards.json 提供。 */
const TEMPLATES: Record<string, ((shot: Board, portrait: string) => string)[]> = {
  'edu-03': [
    (shot, portrait) => page(`
      .portrait {
        width: 620px;
        height: 700px;
        object-fit: cover;
        object-position: center 12%;
        border-radius: 40px;
        margin-bottom: 56px;
      }
      .quote {
        font-size: 92px;
        font-weight: 600;
        line-height: 1.32;
        text-align: center;
      }
      .sub {
        margin-top: 36px;
        background: #f0c14b;
        color: #1a1408;
        font-size: 44px;
        font-weight: 600;
        line-height: 1.35;
        padding: 10px 22px;
      }
    `, `
      ${shot.portrait ? `<img class="portrait" src="${portrait}" alt="" />` : ''}
      <p class="quote">${lines(shot.lines ?? [])}</p>
      <p class="sub">${esc(shot.sub ?? '')}</p>
    `),
    (shot) => page(`
      .thread {
        width: 100%;
        display: flex;
        flex-direction: column;
        gap: 40px;
      }
      .bubble {
        max-width: 78%;
        padding: 32px 36px;
        border-radius: 32px;
        font-size: 52px;
        font-weight: 600;
        line-height: 1.42;
      }
      .bubble.left {
        align-self: flex-start;
        background: #2a261f;
        color: #f4f1ea;
        border-bottom-left-radius: 10px;
        box-shadow: inset 0 0 0 2px rgba(240, 193, 75, 0.5);
      }
      .bubble.right {
        align-self: flex-end;
        background: #1c1c1c;
        color: #d8d3cb;
        border-bottom-right-radius: 10px;
        box-shadow: inset 0 0 0 1px #3a3a3a;
      }
      .hold {
        width: 72px;
        height: 6px;
        border-radius: 3px;
        background: #f0c14b;
        margin: 72px auto 32px;
      }
      .caption {
        font-size: 72px;
        font-weight: 600;
        line-height: 1.3;
        color: #f0c14b;
        text-align: center;
      }
    `, `
      <div class="thread">
        <p class="bubble left">${lines(shot.left ?? [])}</p>
        <p class="bubble right">${lines(shot.right ?? [])}</p>
      </div>
      <div class="hold"></div>
      <p class="caption">${esc(shot.caption ?? '')}</p>
    `),
    (shot) => page(`
      body { padding-left: 56px; padding-right: 56px; }
      .screen {
        width: 100%;
        background: #161616;
        border: 2px solid #3a3a3a;
        border-radius: 44px;
        padding: 36px 32px 40px;
      }
      .head {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 24px;
      }
      .eyebrow {
        font-size: 28px;
        font-weight: 500;
        color: #9c978e;
        letter-spacing: 0.08em;
      }
      .who {
        margin-top: 8px;
        font-size: 56px;
        font-weight: 600;
        line-height: 1.2;
      }
      .badge {
        flex: none;
        margin-top: 4px;
        border: 1px solid rgba(240, 193, 75, 0.55);
        color: #f0c14b;
        font-size: 26px;
        font-weight: 500;
        letter-spacing: 0.12em;
        line-height: 1;
        padding: 10px 16px;
        border-radius: 999px;
      }
      .bubble {
        margin-top: 36px;
        margin-right: 72px;
        background: #2a2a2a;
        border-radius: 28px 28px 28px 8px;
        padding: 26px 28px;
        font-size: 40px;
        font-weight: 600;
        line-height: 1.45;
      }
      .card {
        margin-top: 28px;
        background: #f7f4ee;
        color: #1a1814;
        border-radius: 28px;
        padding: 32px 28px 36px;
        font-size: 40px;
        font-weight: 500;
        line-height: 1.62;
      }
      .card mark {
        background: #f0c14b;
        color: #1a1408;
        font-weight: 600;
        padding: 0 0.08em;
        border-radius: 0.12em;
      }
      .caption {
        margin-top: 44px;
        font-size: 52px;
        font-weight: 600;
        line-height: 1.3;
        color: #f0c14b;
        text-align: center;
      }
    `, `
      <div class="screen">
        <div class="head">
          <div>
            <p class="eyebrow">${esc(shot.eyebrow ?? '')}</p>
            <p class="who">${esc(shot.who ?? '')}</p>
          </div>
          <p class="badge">${esc(shot.badge ?? '')}</p>
        </div>
        <p class="bubble">${lines(shot.bubble ?? [])}</p>
        <div class="card">${(shot.card ?? []).map(cardLine).join('')}</div>
      </div>
      <p class="caption">${esc(shot.caption ?? '')}</p>
    `),
    (shot) => page(`
      .quote {
        width: fit-content;
        margin: 0 auto;
        font-size: 100px;
        font-weight: 600;
        line-height: 1.34;
        text-align: left;
      }
      .rule {
        width: 72px;
        height: 6px;
        border-radius: 3px;
        background: #f0c14b;
        margin: 52px auto 28px;
      }
      .sub {
        font-size: 36px;
        font-weight: 500;
        line-height: 1.4;
        color: #f0c14b;
        letter-spacing: 0.06em;
        text-align: center;
      }
    `, `
      <p class="quote">${lines(shot.quote ?? [])}</p>
      <div class="rule"></div>
      <p class="sub">${esc(shot.sub ?? '')}</p>
    `),
  ],
}

const ids = process.argv.slice(2)
if (ids.length === 0) throw new Error('请传入视频 ID，例如 edu-03')

const boards = JSON.parse(readFileSync(join(DOUYIN_FILMS_DIR, 'boards.json'), 'utf8')) as Record<string, Board[]>
mkdirSync(DOUYIN_FILM_STILLS_DIR, { recursive: true })
const browser = await chromium.launch()
const pageHandle = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 })
try {
  for (const id of ids) {
    const board = boards[id]
    const template = TEMPLATES[id]
    if (!board || !template) throw new Error(`未找到 ${id} 的分镜表或版式`)
    const film = JSON.parse(readFileSync(join(DOUYIN_FILMS_DIR, `${id}.json`), 'utf8')) as { shots: { id: number | string; characterId?: string }[] }
    if (!Array.isArray(film.shots) || film.shots.length !== board.length) {
      throw new Error(`${id} 的镜头数量与分镜表不一致`)
    }
    for (const shot of film.shots) {
      const frame = board.find((item) => item.id === String(shot.id))
      const render = template[Number(shot.id) - 1]
      if (!frame || !render) throw new Error(`${id} 缺少镜头 ${shot.id} 的分镜内容`)
      const portrait = ''
      await pageHandle.setContent(render(frame, portrait), { waitUntil: 'load' })
      await pageHandle.evaluate(() => document.fonts.ready)
      const file = join(DOUYIN_FILM_STILLS_DIR, `${id}-${shot.id}.png`)
      await pageHandle.screenshot({ path: file, type: 'png' })
      console.log(file)
    }
  }
} finally {
  await browser.close()
}
