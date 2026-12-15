import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test, expect } from 'vitest';
import { articleImagePath, platformAssetPath, sendRanged } from '../../src/server/viteApiPlugin.ts'
import { articleAssetsDir, channelItemsDir, platformAssetsDir } from '../../src/paths.ts'

test('文章图片只解析到该篇 assets，拒绝路径穿越', () => {
  const dir = articleAssetsDir('02')
  mkdirSync(dir, { recursive: true })
  const file = path.join(dir, '02-cover.jpg')
  writeFileSync(file, 'jpeg')
  try {
    expect(articleImagePath('02', '02-cover.jpg')).toBe(file)
    expect(articleImagePath('02', 'missing.jpg')).toBe(null)
    expect(articleImagePath('../02', '02-cover.jpg')).toBe(null)
    expect(articleImagePath('02', '../02-cover.jpg')).toBe(null)
    expect(articleImagePath('02', 'nested/02-cover.jpg')).toBe(null)
  } finally {
    rmSync(file, { force: true })
  }
})

test('平台资料素材只接受已注册平台根部的普通文件', () => {
  const dir = platformAssetsDir('wechat')
  mkdirSync(dir, { recursive: true })
  const avatar = path.join(dir, 'avatar.png')
  const outside = path.join(mkdtempSync(path.join(tmpdir(), 'onebis-platform-outside-')), 'outside.png')
  writeFileSync(avatar, 'png')
  writeFileSync(outside, 'outside')
  const link = path.join(dir, 'linked.png')
  try {
    symlinkSync(outside, link)
    expect(platformAssetPath('wechat', 'avatar.png')).toBe(avatar)
    expect(platformAssetPath('wechat', '../profile.json')).toBe(null)
    expect(platformAssetPath('wechat', '..%2Fprofile.json')).toBe(null)
    expect(platformAssetPath('wechat', 'nested/avatar.png')).toBe(null)
    expect(platformAssetPath('../wechat', 'avatar.png')).toBe(null)
    expect(platformAssetPath('unknown', 'avatar.png')).toBe(null)
    expect(platformAssetPath('wechat', 'linked.png')).toBe(null)
  } finally {
    rmSync(link, { force: true })
    rmSync(avatar, { force: true })
    rmSync(path.dirname(outside), { recursive: true, force: true })
  }
})

test('公众号目录没有这张图时，从同编号的长文素材里取', () => {
  const name = 'sspai-only-figure.jpg'
  const sspaiDir = path.join(channelItemsDir('sspai'), '01', 'assets')
  mkdirSync(sspaiDir, { recursive: true })
  writeFileSync(path.join(sspaiDir, name), 'jpeg')
  expect(articleImagePath('01', name)).toBe(path.join(sspaiDir, name))

  const wechatDir = articleAssetsDir('01')
  mkdirSync(wechatDir, { recursive: true })
  writeFileSync(path.join(wechatDir, name), 'jpeg')
  expect(articleImagePath('01', name)).toBe(path.join(wechatDir, name))
})

test('标杆文件按字节区间返回，视频才能拖动进度', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ranged-'))
  const abs = path.join(dir, 'a.mp4')
  writeFileSync(abs, '0123456789')
  const server = createServer((req, res) => sendRanged(req, res, req.url === '/none' ? `${abs}.x` : abs, 'video/mp4'))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  try {
    const whole = await fetch(url)
    expect(whole.status).toBe(200)
    expect(whole.headers.get('accept-ranges')).toBe('bytes')
    expect(await whole.text()).toBe('0123456789')

    const part = await fetch(url, { headers: { range: 'bytes=2-4' } })
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe('bytes 2-4/10')
    expect(await part.text()).toBe('234')

    const tail = await fetch(url, { headers: { range: 'bytes=-3' } })
    expect(await tail.text()).toBe('789')

    const open = await fetch(url, { headers: { range: 'bytes=7-' } })
    expect(await open.text()).toBe('789')

    const out = await fetch(url, { headers: { range: 'bytes=20-30' } })
    expect(out.status).toBe(416)
    await out.arrayBuffer()

    const missing = await fetch(`${url}/none`)
    expect(missing.status).toBe(404)
    await missing.arrayBuffer()
  } finally {
    server.close()
  }
})
