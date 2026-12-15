import { lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'
import {
  listSkillHints,
  loadContentSkills,
  readSkillDocument,
  readSkillFile,
  setSkillAgentLink,
  setSkillEnabled,
  skillsCovering,
  skillsForStandard,
  skillsOverview,
} from '../../src/core/skills.ts'

function skill(dir: string, name: string, extra = ''): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    path.join(dir, 'SKILL.md'),
    `---\nname: ${name}\ndescription: ${name} 的说明。\n${extra}metadata:\n  version: "1.0.0"\n---\n\n# ${name}\n`,
  )
  writeFileSync(path.join(dir, 'CHANGELOG.md'), `## 1.0.0 — 2026-11-23\n\n- 建立。\n`)
}

test('只发现 skills 的直接子目录，并用 paths 覆盖稿件', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'onebis-skills-'))
  try {
    skill(path.join(root, 'skills/demo-skill'), 'demo-skill', 'paths:\n  - wechat/**\n')
    skill(path.join(root, 'skills/nested/note'), 'note')
    const docs = loadContentSkills(root)
    expect(docs.map((doc) => doc.name)).toEqual(['demo-skill'])
    expect(docs[0]?.paths).toEqual(['wechat/**'])
    expect(docs[0]?.dir).toBe('skills/demo-skill')
    expect(skillsCovering('wechat/items/01', root).map((doc) => doc.name)).toEqual(['demo-skill'])
    expect(skillsCovering('xiaohongshu/notes/01', root)).toEqual([])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('技能目录不含正文，读取时才带回链接到的说明，且不走出技能目录', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'onebis-skills-'))
  try {
    const skillDir = path.join(root, 'skills/demo-skill')
    skill(skillDir, 'demo-skill', 'paths:\n  - wechat/**\n')
    writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      `---
name: demo-skill
description: 写公众号。
paths:
  - wechat/**
metadata:
  version: "1.0.0"
---

# 写稿

见 [指南](references/guide.md) 和 [外面](../../outside.md)。
`,
    )
    mkdirSync(path.join(skillDir, 'references'), { recursive: true })
    writeFileSync(path.join(skillDir, 'references/guide.md'), '本刊声音在这里。\n')
    writeFileSync(path.join(root, 'outside.md'), '不应被读到。\n')

    const hints = listSkillHints(root)
    expect(hints).toEqual([
      {
        name: 'demo-skill',
        description: '写公众号。',
        paths: ['wechat/**'],
        dir: 'skills/demo-skill',
      },
    ])
    expect(JSON.stringify(hints)).not.toContain(root)

    const doc = readSkillDocument('demo-skill', undefined, root)
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    expect(doc.data.body).toContain('见 [指南](references/guide.md)')
    expect(doc.data.files).toEqual([{ path: 'references/guide.md', text: '本刊声音在这里。\n' }])
    expect(JSON.stringify(doc.data)).not.toContain('不应被读到')
    expect(JSON.stringify(doc.data)).not.toContain(root)

    expect(readSkillDocument('missing', undefined, root).ok).toBe(false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('停用技能后落盘保持，且不再接入写稿覆盖与产线成稿标准', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'onebis-skills-'))
  const agentHome = mkdtempSync(path.join(tmpdir(), 'onebis-agent-home-'))
  try {
    skill(path.join(root, 'skills/demo-skill'), 'demo-skill', 'paths:\n  - wechat/**\n')
    mkdirSync(path.join(root, 'skills/broken'), { recursive: true })
    writeFileSync(path.join(root, 'skills/broken/SKILL.md'), '# broken\n')

    const initial = skillsOverview(root, agentHome)
    expect(initial.coveredLines).toEqual(['wechat'])
    expect(initial.totalLines).toBe(16)

    const paused = setSkillEnabled('skills/demo-skill', false, root, agentHome)
    expect(paused.ok).toBe(true)
    if (paused.ok) {
      expect(paused.overview.coveredLines).toEqual([])
      expect(paused.overview.skills.find((s) => s.name === 'demo-skill')?.enabled).toBe(false)
    }
    expect(skillsCovering('wechat/items/01', root)).toEqual([])
    expect(skillsForStandard('wechat', root)).toEqual([])
    expect(listSkillHints(root)).toEqual([])
    expect(readSkillDocument('demo-skill', undefined, root).ok).toBe(false)
    expect(readSkillDocument('broken', undefined, root).ok).toBe(false)

    const brokenEnable = setSkillEnabled('skills/broken', true, root, agentHome)
    expect(brokenEnable).toEqual({ ok: false, code: 'broken' })

    const resumed = setSkillEnabled('skills/demo-skill', true, root, agentHome)
    expect(resumed.ok).toBe(true)
    expect(skillsCovering('wechat/items/01', root).map((doc) => doc.name)).toEqual(['demo-skill'])
    expect(readSkillDocument('demo-skill', undefined, root).ok).toBe(true)

    const insideFile = readSkillFile('skills/demo-skill', 'SKILL.md', root)
    expect(insideFile.ok).toBe(true)
    expect(readSkillFile('skills/demo-skill', '../broken/SKILL.md', root)).toEqual({
      ok: false,
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(agentHome, { recursive: true, force: true })
  }
})

test('外部代理目录软链创建、解除，且保护已有同名实体目录不被覆盖', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'onebis-skills-'))
  const agentHome = mkdtempSync(path.join(tmpdir(), 'onebis-agent-home-'))
  try {
    const skillDir = path.join(root, 'skills/demo-skill')
    skill(skillDir, 'demo-skill', 'paths:\n  - wechat/**\n')

    const occupiedDir = path.join(agentHome, '.claude/skills/demo-skill')
    mkdirSync(occupiedDir, { recursive: true })
    writeFileSync(path.join(occupiedDir, 'keep.txt'), 'user-file')

    const linked = setSkillAgentLink('skills/demo-skill', 'cursor', true, root, agentHome)
    expect(linked.ok).toBe(true)
    const cursorLink = path.join(agentHome, '.cursor/skills/demo-skill')
    expect(lstatSync(cursorLink).isSymbolicLink()).toBe(true)
    expect(realpathSync(cursorLink)).toBe(realpathSync(skillDir))

    const overview = skillsOverview(root, agentHome)
    const agents = overview.skills[0]!.agents
    expect(agents.find((a) => a.id === 'cursor')?.status).toBe('linked')
    expect(agents.find((a) => a.id === 'claude-code')?.status).toBe('occupied')

    const refuseOverwrite = setSkillAgentLink('skills/demo-skill', 'claude-code', true, root, agentHome)
    expect(refuseOverwrite).toEqual({ ok: false, code: 'occupied' })

    const refuseUnlinkOccupied = setSkillAgentLink('skills/demo-skill', 'claude-code', false, root, agentHome)
    expect(refuseUnlinkOccupied).toEqual({ ok: false, code: 'occupied' })

    const unlinked = setSkillAgentLink('skills/demo-skill', 'cursor', false, root, agentHome)
    expect(unlinked.ok).toBe(true)
    expect(() => lstatSync(cursorLink)).toThrow()
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(agentHome, { recursive: true, force: true })
  }
})
