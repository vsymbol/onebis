import { lstatSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test, expect } from 'vitest'
import { CONTENT_ROOT } from '../../src/paths.ts'
import { skillsForStandard } from '../../src/core/skills.ts'
import { handleApi } from '../../src/server/api.ts'

// 破损技能用例会增删 skills/broken。contentRoot.ts 已给该测试文件独立的临时内容根，
// 这里直接用它，避免再复制一份技能目录。

type SkillDocPayload = {
  name: string
  version: string
  description: string
  dir: string
  paths: string[]
  enabled: boolean
  coveredLines: string[]
  agents: { id: string; status: string }[]
  checks: { id: string; ok: boolean }[]
  body: string
  issues: { file: string; message: string }[]
  files: string[]
  changelog: { version: string; date: string; notes: string[] }[]
}
type SkillsPayload = { skills: SkillDocPayload[]; coveredLines: string[]; totalLines: number }

function fetchSkills(): SkillsPayload {
  const result = handleApi(new URL('/api/skills', 'http://127.0.0.1'))
  expect(result?.status).toBe(200)
  return JSON.parse(result?.body ?? '{}') as SkillsPayload
}

test('技能总览只发现内容根 skills 的直接子目录，并读出 paths 与核验结果', () => {
  const body = fetchSkills()
  expect(body.totalLines).toBe(16)
  const doc = body.skills.find((skill) => skill.name === 'wechat-article-demo')
  expect(doc).toBeTruthy()
  expect(doc!.dir).toBe('skills/wechat-article-demo')
  expect(doc!.paths).toEqual(['wechat/**'])
  expect(doc!.coveredLines).toEqual(['wechat'])
  expect(doc!.checks.every((check) => check.ok)).toBe(true)
  expect(skillsForStandard('wechat').map((skill) => skill.name)).toEqual(['wechat-article-demo'])
  expect(skillsForStandard('x')).toEqual([])
  expect(doc!.version).toBe('1.0.1')
  expect(doc!.description).toContain('三个动作')
  expect(doc!.issues).toEqual([])
  expect(doc!.files).toContain('SKILL.md')
  expect(doc!.files).toContain('references/guide.md')
  expect(doc!.files).toContain('assets/brief-template.md')
  expect(doc!.changelog[0]?.version).toBe('1.0.1')
  expect(doc!.changelog[0]?.notes.length).toBeGreaterThan(0)
  expect(doc!.body).toContain('# 写稿')
})

test('破损 skill 会报出缺失字段、断链与缺 CHANGELOG 的问题', () => {
  const dir = path.join(CONTENT_ROOT, 'skills/broken')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    path.join(dir, 'SKILL.md'),
    '---\nname: broken\nmetadata:\n  version: "0.1.0"\n---\n\n见 [指南](references/missing.md)。\n',
    'utf8',
  )
  try {
    const body = fetchSkills()
    const doc = body.skills.find((skill) => skill.name === 'broken')
    expect(doc).toBeTruthy()
    expect(doc!.version).toBe('0.1.0')
    const messages = doc!.issues.map((issue) => issue.message).join('；')
    expect(messages).toContain('description')
    expect(messages).toContain('references/missing.md')
    expect(messages).toContain('CHANGELOG')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('接口支持停用/启用技能与外部代理目录一键软链', () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'onebis-skills-api-'))
  const prevHome = process.env.ONEBIS_AGENT_HOME
  const prevState = process.env.ONEBIS_SKILLS_STATE_FILE
  process.env.ONEBIS_AGENT_HOME = path.join(tempDir, 'home')
  process.env.ONEBIS_SKILLS_STATE_FILE = path.join(tempDir, 'skills-state.json')
  try {
    const toggleOff = handleApi(new URL('/api/skills/toggle', 'http://127.0.0.1'), {
      method: 'POST',
      body: JSON.stringify({ dir: 'skills/wechat-article-demo', enabled: false }),
    })
    expect(toggleOff?.status).toBe(200)
    const pausedPayload = JSON.parse(toggleOff?.body ?? '{}') as SkillsPayload
    expect(pausedPayload.coveredLines).toEqual([])
    expect(pausedPayload.skills.find((s) => s.name === 'wechat-article-demo')?.enabled).toBe(false)

    const toggleOn = handleApi(new URL('/api/skills/toggle', 'http://127.0.0.1'), {
      method: 'POST',
      body: JSON.stringify({ dir: 'skills/wechat-article-demo', enabled: true }),
    })
    expect(toggleOn?.status).toBe(200)
    const activePayload = JSON.parse(toggleOn?.body ?? '{}') as SkillsPayload
    expect(activePayload.coveredLines).toEqual(['wechat'])

    const linkRes = handleApi(new URL('/api/skills/link', 'http://127.0.0.1'), {
      method: 'POST',
      body: JSON.stringify({ dir: 'skills/wechat-article-demo', agent: 'cursor', linked: true }),
    })
    expect(linkRes?.status).toBe(200)
    const linkTarget = path.join(tempDir, 'home/.cursor/skills/wechat-article-demo')
    expect(lstatSync(linkTarget).isSymbolicLink()).toBe(true)

    const unlinkRes = handleApi(new URL('/api/skills/link', 'http://127.0.0.1'), {
      method: 'POST',
      body: JSON.stringify({ dir: 'skills/wechat-article-demo', agent: 'cursor', linked: false }),
    })
    expect(unlinkRes?.status).toBe(200)
    expect(() => lstatSync(linkTarget)).toThrow()

    const fileRes = handleApi(
      new URL('/api/skills/file?dir=skills%2Fwechat-article-demo&path=references%2Fguide.md', 'http://127.0.0.1'),
    )
    expect(fileRes?.status).toBe(200)
    const filePayload = JSON.parse(fileRes?.body ?? '{}') as { path: string; text: string; truncated: boolean }
    expect(filePayload.path).toBe('references/guide.md')
    expect(filePayload.truncated).toBe(false)
    expect(filePayload.text.length).toBeGreaterThan(20)

    const escapeRes = handleApi(
      new URL('/api/skills/file?dir=skills%2Fwechat-article-demo&path=..%2F..%2Fpackage.json', 'http://127.0.0.1'),
    )
    expect(escapeRes?.status).toBe(404)
  } finally {
    if (prevHome === undefined) delete process.env.ONEBIS_AGENT_HOME
    else process.env.ONEBIS_AGENT_HOME = prevHome
    if (prevState === undefined) delete process.env.ONEBIS_SKILLS_STATE_FILE
    else process.env.ONEBIS_SKILLS_STATE_FILE = prevState
    rmSync(tempDir, { recursive: true, force: true })
  }
})
