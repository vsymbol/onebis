import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { savePlatformPyramid } from '../../src/core/platformKit.ts'
import {
  nextPyramidLayerName,
  normalizePyramidLayers,
  pyramidLayerShape,
  PYRAMID_JOB_MAX,
  PYRAMID_LAYER_MAX,
  PYRAMID_NAME_MAX,
  PYRAMID_OPEN_MAX,
} from '../../src/core/pyramid.ts'
import { apiText } from '../../src/locale/apiCopy.ts'
import { platformProfileFile } from '../../src/paths.ts'
import { handleApi } from '../../src/server/api.ts'
import { copyEn } from '../../web/src/lib/copy/en.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'

test('金字塔层数和字数有上限，链接只接受站内路径', () => {
  expect(copyZh.channelKit.layerMax).toBe(apiText('zh', 'pyramidTooMany'))
  expect(copyEn.channelKit.layerMax).toBe(apiText('en', 'pyramidTooMany'))
  expect(apiText('zh', 'pyramidTooMany')).toContain(String(PYRAMID_LAYER_MAX))

  const ok = normalizePyramidLayers([
    { name: '  选题  ', job: '定一个中心问题', href: '/wechat' },
    { name: '制作', job: '', open: '  按材料写  ' },
  ])
  expect(ok).toEqual({
    ok: true,
    layers: [
      { name: '选题', job: '定一个中心问题', href: '/wechat' },
      { name: '制作', open: '按材料写' },
    ],
  })

  expect(normalizePyramidLayers(Array.from({ length: PYRAMID_LAYER_MAX + 1 }, (_, i) => ({ name: `层 ${i}` }))).ok).toBe(false)
  expect(normalizePyramidLayers([{ name: '   ' }])).toEqual({ ok: false, error: 'pyramidName' })
  expect(normalizePyramidLayers([{ name: '层'.repeat(PYRAMID_NAME_MAX + 1) }])).toEqual({ ok: false, error: 'pyramidName' })
  expect(normalizePyramidLayers([{ name: '层', job: '责'.repeat(PYRAMID_JOB_MAX + 1) }])).toEqual({ ok: false, error: 'pyramidJob' })
  expect(normalizePyramidLayers([{ name: '层', open: '注'.repeat(PYRAMID_OPEN_MAX + 1) }])).toEqual({ ok: false, error: 'pyramidOpen' })
  expect(normalizePyramidLayers([{ name: '层', href: 'javascript:alert(1)' }])).toEqual({ ok: false, error: 'pyramidHref' })
  expect(normalizePyramidLayers([{ name: '层', href: 'https://example.com' }])).toEqual({ ok: false, error: 'pyramidHref' })
  expect(nextPyramidLayerName([{ name: '新的一层' }, { name: '新的一层 2' }], '新的一层')).toBe('新的一层 3')
})

test('金字塔上下层边线相接，顶层留出平顶', () => {
  expect(pyramidLayerShape(0, 1)).toEqual({ width: '100%', inset: '0%' })
  for (const count of [2, 4, 8, 10]) {
    const shapes = Array.from({ length: count }, (_, index) => pyramidLayerShape(index, count))
    expect(shapes[0]?.width).toBe('52%')
    expect(shapes[count - 1]?.width).toBe('100%')
    const tipBottom = parseFloat(shapes[0]?.width ?? '')
    const tipTop = tipBottom * (1 - (2 * parseFloat(shapes[0]?.inset ?? '')) / 100)
    expect(tipTop).toBeGreaterThan(35)
    for (let index = 1; index < count; index++) {
      const previous = parseFloat(shapes[index - 1]?.width ?? '')
      const bottom = parseFloat(shapes[index]?.width ?? '')
      const inset = parseFloat(shapes[index]?.inset ?? '')
      const top = bottom * (1 - (2 * inset) / 100)
      expect(top).toBeCloseTo(previous, 2)
    }
  }
})

test('保存金字塔只替换层级，账号其余字段保持原样', () => {
  // 没有预设 profile.json 时，保存接口会自动创建一份默认文件。
  // 这里手动写一份，让后续断言有原始内容可比。
  if (!existsSync(platformProfileFile('wechat'))) {
    mkdirSync(path.dirname(platformProfileFile('wechat')), { recursive: true })
    writeFileSync(
      platformProfileFile('wechat'),
      JSON.stringify({ name: '我的公众号', promise: '', avatarFile: '', pyramid: { idea: '', aims: [], layers: [] } }, null, 2),
    )
  }
  const before = readFileSync(platformProfileFile('wechat'), 'utf8')
  const account = JSON.parse(before) as {
    name: string
    pyramid: { idea: string; aims: string[]; layers: { name: string }[] }
  }
  try {
    const rejected = handleApi(new URL('http://127.0.0.1/api/account/wechat'), {
      method: 'PATCH',
      body: JSON.stringify({ layers: [{ name: '  ' }] }),
    })
    expect(rejected?.status).toBe(400)
    expect(readFileSync(platformProfileFile('wechat'), 'utf8')).toBe(before)

    const layers = [
      { name: '选题', job: '定一个中心问题', href: '/wechat' },
      { name: '制作', job: '写完这一篇', open: '按材料写' },
    ]
    const saved = handleApi(new URL('http://127.0.0.1/api/account/wechat'), {
      method: 'PATCH',
      body: JSON.stringify({ layers }),
    })
    expect(saved?.status).toBe(200)
    const body = JSON.parse(saved?.body ?? '{}') as {
      name: string
      pyramid: { idea: string; aims: string[]; layers: typeof layers }
    }
    expect(body.name).toBe(account.name)
    expect(body.pyramid.idea).toBe(account.pyramid.idea)
    expect(body.pyramid.aims).toEqual(account.pyramid.aims)
    expect(body.pyramid.layers).toEqual(layers)

    const again = savePlatformPyramid('wechat', [{ name: '看数字', job: '看趋势' }])
    expect(again.ok).toBe(true)
    const kit = handleApi(new URL('http://127.0.0.1/api/platform-kit/wechat'))
    const kitBody = JSON.parse(kit?.body ?? '{}') as { positioning: { layers: { name: string; job?: string }[] } }
    expect(kitBody.positioning.layers).toEqual([{ name: '看数字', job: '看趋势' }])

    const tooMany = handleApi(new URL('http://127.0.0.1/api/account/wechat'), {
      method: 'PATCH',
      body: JSON.stringify({ layers: Array.from({ length: PYRAMID_LAYER_MAX + 1 }, (_, i) => ({ name: `层 ${i}` })) }),
    })
    expect(tooMany?.status).toBe(400)
    expect(JSON.parse(readFileSync(platformProfileFile('wechat'), 'utf8')).pyramid.layers).toEqual([{ name: '看数字', job: '看趋势' }])
  } finally {
    writeFileSync(platformProfileFile('wechat'), before)
  }
})
