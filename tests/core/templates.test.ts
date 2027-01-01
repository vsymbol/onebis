import { test, expect } from 'vitest'
import { LINE_OUTLETS, type StudioLine } from '../../src/core/ship.ts'
import { PLATFORM_MATERIALS } from '../../src/core/platformMaterials/index.ts'

const LINES = Object.keys(LINE_OUTLETS) as StudioLine[]

test('十六个平台各有一份内置稿件模板，每一套都有标准格式、结构、风格与来源', () => {
  for (const line of LINES) {
    const templates = PLATFORM_MATERIALS[line].templates
    expect(templates.length, line).toBeGreaterThanOrEqual(2)
    const ids = new Set<string>()
    for (const t of templates) {
      expect(ids.has(t.id), `${line}/${t.id}`).toBe(false)
      ids.add(t.id)
      expect(t.name.trim().length, `${line}/${t.id}`).toBeGreaterThan(0)
      expect(t.when.trim().length, `${line}/${t.id}`).toBeGreaterThan(0)
      expect(t.format.trim().length, `${line}/${t.id}`).toBeGreaterThan(0)
      expect(t.style.trim().length, `${line}/${t.id}`).toBeGreaterThan(0)
      expect(t.beats.length, `${line}/${t.id}`).toBeGreaterThanOrEqual(2)
      expect(t.avoid.length, `${line}/${t.id}`).toBeGreaterThan(0)
      expect(t.sources.length, `${line}/${t.id}`).toBeGreaterThan(0)
      for (const source of t.sources) {
        expect(source.url, `${line}/${t.id}`).toMatch(/^https?:\/\//)
        expect(source.name.trim().length, `${line}/${t.id}`).toBeGreaterThan(0)
      }
    }
  }
})

test('平台资料里没有占位域名，定位和规则都带来源，抖音与视频号各自一套模板', () => {
  expect(JSON.stringify(PLATFORM_MATERIALS)).not.toContain('example.com')
  expect(PLATFORM_MATERIALS.douyin.templates).not.toEqual(PLATFORM_MATERIALS['wechat-channels'].templates)
  for (const line of LINES) {
    const material = PLATFORM_MATERIALS[line]
    for (const heading of ['## 平台自述', '## 面向的读者', '## 来源']) {
      expect(material.positioning, line).toContain(heading)
    }
    expect(material.positioning, line).not.toContain('账号面向的读者')
    for (const heading of ['## 发布规格', '## 内容红线', '## 审核与分发要点', '## 来源']) {
      expect(material.rules, line).toContain(heading)
    }
    for (const text of [material.positioning, material.rules]) {
      expect(text, line).toMatch(/https?:\/\//)
    }
  }
})

test('少数派平台规则写明题图比例与建议尺寸', () => {
  expect(PLATFORM_MATERIALS.sspai.rules).toContain('4:3')
  expect(PLATFORM_MATERIALS.sspai.rules).toContain('1600×1200')
})

test('公众号、掘金和小红书的平台规则写明封面比例与建议尺寸', () => {
  expect(PLATFORM_MATERIALS.wechat.rules).toContain('2.35:1')
  expect(PLATFORM_MATERIALS.wechat.rules).toContain('900×383')
  expect(PLATFORM_MATERIALS.juejin.rules).toContain('1303×734')
  expect(PLATFORM_MATERIALS.xiaohongshu.rules).toContain('3:4')
})

test('定位与规则中的脚注定义和引用一一对应，不残留旧来源链接', () => {
  const dead = ['agree.xiaohongshu.com/h5/terms/ZXXY20221213003', 'xiaohongshu.com/crown/community/convention']
  for (const line of LINES) {
    for (const text of [PLATFORM_MATERIALS[line].positioning, PLATFORM_MATERIALS[line].rules]) {
      const [body = '', sources = ''] = text.split('\n## 来源\n')
      const refs = new Set([...body.matchAll(/\[\^(\d+)\](?!:)/g)].map((m) => m[1]))
      const defs = [...sources.matchAll(/^\[\^(\d+)\]: \[[^\]]+\]\(https?:\/\/[^)]+\)$/gm)]
      expect(defs.length, line).toBe(refs.size)
      expect(new Set(defs.map((m) => m[1])), line).toEqual(refs)
      expect(sources.trim(), line).not.toBe('')
      for (const url of dead) expect(text, line).not.toContain(url)
    }
  }
})
