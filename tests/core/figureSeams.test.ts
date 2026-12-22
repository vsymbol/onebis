import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, expect } from 'vitest';
import { fileURLToPath } from 'node:url'
import { isBitmapFigure } from '../../src/core/blocks.ts'
import { type Article, loadArticles } from '../../src/core/article.ts'
import { ARTICLES_DIR, articleAssetsDir } from '../../src/paths.ts'
import { pythonCommand } from '../python.ts'

const COVER_UPLOAD_W = 900
const COVER_UPLOAD_H = 383

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ship = readFileSync(join(root, 'web/src/lib/shipPng.ts'), 'utf8')

function isGitLfsPointer(filePath: string): boolean {
  return readFileSync(filePath)
    .subarray(0, 80)
    .toString('utf8')
    .startsWith('version https://git-lfs.github.com/spec')
}

test('位图导出先画图案再切边角，楔形才铺正文白', () => {
  const bitmap = ship.slice(ship.indexOf('export async function rasterizeArticleImage'))
  const branch = bitmap.slice(0, bitmap.indexOf('const svg = await'))
  const drawAt = branch.indexOf('ctx.drawImage(img')
  const evenoddAt = branch.indexOf("clip('evenodd')")
  expect(drawAt >= 0, '位图导出须画出原图').toBeTruthy()
  expect(evenoddAt > drawAt, '须先画图案，再用偶数奇规则切掉四角楔形').toBeTruthy()
  expect(branch).toMatch(/#ffffff/)
  expect(
    branch.includes("fillRect(0, 0, canvas.width, canvas.height)\n    const r = figureCornerRadius")
  ).toBe(false)
})

function numberedArticles(dir = ARTICLES_DIR): Article[] {
  return loadArticles(dir).filter((article) => /^\d+$/.test(article.id));
}

test('开篇插图四角不是浅色衬底', () => {
  const files = numberedArticles()
    .flatMap((article) =>
      article.blocks.flatMap((block) =>
        block.type === 'figure' && block.file ? [{ file: block.file, dir: articleAssetsDir(article.id) }] : [],
      ),
    )
    .filter(({ file }) => isBitmapFigure(file))
    .filter(({ file, dir }) => !isGitLfsPointer(join(dir, file)))
    .sort((a, b) => a.file.localeCompare(b.file))
  if (files.length === 0) return
  const script = `
from pathlib import Path
import json, sys
from PIL import Image
files = json.loads(sys.argv[1])
bad = []
for row in files:
    name, dir_path = row['file'], Path(row['dir'])
    im = Image.open(dir_path / name).convert('RGB')
    w, h = im.size
    n = 8
    corners = []
    for x0, y0 in [(0, 0), (w - n, 0), (0, h - n), (w - n, h - n)]:
        acc = [0, 0, 0]
        for y in range(y0, y0 + n):
            for x in range(x0, x0 + n):
                p = im.getpixel((x, y))
                acc[0] += p[0]; acc[1] += p[1]; acc[2] += p[2]
        corners.append(tuple(v // (n * n) for v in acc))
    light = []
    for r, g, b in corners:
        light.append(min(r, g, b) >= 210 and max(r, g, b) - min(r, g, b) < 30)
    if all(light):
        bad.append(name + ':' + str(corners))
if bad:
    print('\\n'.join(bad))
    sys.exit(1)
`
  const result = spawnSync(pythonCommand, ['-c', script, JSON.stringify(files)], {
    encoding: 'utf8',
  })
  expect(result.status, result.stdout + result.stderr).toBe(0)
})

function articleFigureFiles(article: Article): string[] {
  return [
    ...(article.cover ? [article.cover.art] : []),
    ...article.blocks.flatMap((block) => (block.type === 'figure' && block.file ? [block.file] : [])),
  ]
}

function articleFinalAssetsDir(article: Article): string {
  const root = article.sourcePath.endsWith(`${join('content.json')}`)
    ? dirname(article.sourcePath)
    : dirname(dirname(article.sourcePath))
  return join(root, 'assets')
}

function assertArticleFigureFilesExist(articles: Article[]): void {
  const missing: string[] = []
  for (const article of articles) {
    const assetsDir = articleFinalAssetsDir(article)
    for (const file of articleFigureFiles(article)) {
      const filePath = join(assetsDir, file)
      if (!existsSync(filePath)) missing.push(`${article.id} 引用的图片缺失：${filePath}`)
    }
  }
  expect(missing.length, missing.join('\n')).toBe(0)
}

test('当前公众号稿的封面和配图都存在于定稿的 assets', () => {
  const articles = numberedArticles()
  expect(articles.length > 0, '须至少载入一篇公众号稿').toBeTruthy()
  assertArticleFigureFilesExist(articles)
})

test('落盘封面就是发稿尺寸 900×383 的 PNG', () => {
  const covers = numberedArticles()
    .map((article) => ({
      id: article.id,
      file: article.cover?.art ?? '',
      dir: articleFinalAssetsDir(article),
    }))
    .filter((row) => !isGitLfsPointer(join(row.dir, row.file)))
  if (covers.length === 0) return
  expect(covers.every((row) => row.file.endsWith('.png'))).toBeTruthy()
  const bad = covers.flatMap((row) => {
    const bytes = readFileSync(join(row.dir, row.file))
    const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    if (!png) return [`${row.id} ${row.file} 不是 PNG`]
    const width = bytes.readUInt32BE(16)
    const height = bytes.readUInt32BE(20)
    return width === COVER_UPLOAD_W && height === COVER_UPLOAD_H
      ? []
      : [`${row.id} ${row.file} ${width}x${height}`]
  })
  expect(bad, bad.join('\n')).toEqual([])
})

test('缺少当前稿引用的图片时校验失败', async () => {
  const articlesDir = await mkdtemp(join(tmpdir(), 'wechat-article-images-'))
  try {
    const articleDir = join(articlesDir, '01')
    await mkdir(join(articleDir, 'assets'), { recursive: true })
    await writeFile(
      join(articleDir, 'item.json'),
      JSON.stringify({
        channel: 'wechat',
        id: '01',
        title: '夹具文章',
        contentKind: 'text',
        contentType: 'article',
        stage: 'draft',
        revision: 'figure',
        publishedRevision: null,
        publishedAt: null,
        ship: {},
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    )
    await writeFile(
      join(articleDir, 'content.json'),
      JSON.stringify({
        id: '01',
        title: '夹具文章',
        status: 'draft',
        cover: { art: 'missing-cover.png' },
        blocks: [
          { type: 'figure', file: 'missing-figure.jpg', title: '', script: '', caption: '' },
          { type: 'figure', file: 'missing-hook.jpg', title: '', script: '', caption: '' },
        ],
      }),
    )

    expect(() => assertArticleFigureFilesExist(loadArticles(articlesDir))).toThrow(/missing-cover\.png[\s\S]*missing-figure\.jpg[\s\S]*missing-hook\.jpg/)
  } finally {
    await rm(articlesDir, { recursive: true, force: true })
  }
})
