// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { SkillDoc, SkillsOverviewPayload } from '../../src/core/skills.ts'
import { SkillsPage } from '../../web/src/pages/Skills.tsx'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'

function skillFixture(overrides: Partial<SkillDoc> = {}): SkillDoc {
  return {
    name: 'wechat-article-demo',
    dir: 'skills/wechat-article-demo',
    description: '公众号写稿与审校技能',
    paths: ['wechat/**'],
    version: '1.0.1',
    compatibility: 'Onebis',
    license: 'MIT',
    body: '# 写稿\n\n先核对事实，再落到段落。',
    files: ['SKILL.md', 'CHANGELOG.md', 'references/guide.md', 'assets/brief-template.md'],
    templateFiles: ['assets/brief-template.md'],
    hasVoiceGuide: true,
    coveredLines: ['wechat'],
    enabled: true,
    checks: [
      { id: 'frontmatter', ok: true, detail: 'name、description、version 完整' },
      { id: 'dirname', ok: true, detail: '目录名与 name 一致' },
      { id: 'links', ok: true, detail: '2' },
      { id: 'changelog', ok: true, detail: '版本记录一致' },
    ],
    agents: [
      { id: 'cursor', label: 'Cursor', displayPath: '~/.cursor/skills/wechat-article-demo', status: 'available' },
      { id: 'claude-code', label: 'Claude Code', displayPath: '~/.claude/skills/wechat-article-demo', status: 'linked' },
    ],
    changelog: [{ version: '1.0.1', date: '2026-12-11', notes: ['补充审校检查项'] }],
    updatedAt: '2026-12-11T08:00:00.000Z',
    issues: [],
    ...overrides,
  }
}

function overview(skills: SkillDoc[]): SkillsOverviewPayload {
  const covered = new Set(skills.filter((s) => s.enabled && s.issues.length === 0).flatMap((s) => s.coveredLines))
  return { skills, totalLines: 16, coveredLines: [...covered] }
}

let currentSkills: SkillDoc[] = []

function serveSkills(initial: SkillDoc[]) {
  currentSkills = initial
  const requests: Array<{ url: string; body?: Record<string, unknown> }> = []
  server.use(
    http.get('/api/skills', () => HttpResponse.json(overview(currentSkills))),
    http.get('/api/skills/file', ({ request }) => {
      const url = new URL(request.url)
      const rel = url.searchParams.get('path') ?? ''
      const text = rel === 'assets/brief-template.md' ? '# 简报模板\n\n- 核心事实' : '# 本刊声音\n\n用事实和例子说话。'
      return HttpResponse.json({ path: rel, text, truncated: false })
    }),
    http.post('/api/skills/toggle', async ({ request }) => {
      const body = (await request.json()) as { dir: string; enabled: boolean }
      requests.push({ url: '/api/skills/toggle', body })
      currentSkills = currentSkills.map((skill) =>
        skill.dir === body.dir ? { ...skill, enabled: body.enabled } : skill,
      )
      return HttpResponse.json(overview(currentSkills))
    }),
    http.post('/api/skills/link', async ({ request }) => {
      const body = (await request.json()) as { dir: string; agent: string; linked: boolean }
      requests.push({ url: '/api/skills/link', body })
      currentSkills = currentSkills.map((skill) =>
        skill.dir === body.dir
          ? {
              ...skill,
              agents: skill.agents.map((agent) =>
                agent.id === body.agent ? { ...agent, status: body.linked ? 'linked' : 'available' } : agent,
              ),
            }
          : skill,
      )
      return HttpResponse.json(overview(currentSkills))
    }),
    http.get('/api/platform-kit/:line', () =>
      HttpResponse.json({ positioning: { base: null, aims: [], layers: [], text: '' }, templates: [], standards: [], standardSkills: [] }),
    ),
  )
  return { requests }
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('studio-locale', 'zh')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

test('技能检视台支持搜索筛选、外部代理接入、启停切换与正文/文件/历史页签', async () => {
  const user = userEvent.setup()
  const api = serveSkills([skillFixture()])
  renderWithProviders(<SkillsPage />)

  expect(await screen.findByRole('heading', { name: '技能', exact: true, level: 1 })).toBeTruthy()
  const rail = screen.getByRole('complementary', { name: '技能' })
  expect(rail.textContent).toContain('已覆盖 1 / 16 个平台')
  expect(rail.textContent).toContain('校验全部通过')

  const search = screen.getByRole('searchbox', { name: '搜索技能' })
  await user.type(search, '不存在的技能')
  expect(screen.getByText('未找到符合条件的技能')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '清除筛选' }))
  expect((screen.getByRole('searchbox', { name: '搜索技能' }) as HTMLInputElement).value).toBe('')
  expect(document.querySelectorAll('.skills-list .skills-item')).toHaveLength(1)

  const doc = screen.getByRole('region', { name: 'wechat-article-demo' })
  const cursorCard = doc.querySelector('.skills-agent-card') as HTMLElement
  expect(cursorCard.textContent).toContain('Cursor')
  expect(cursorCard.textContent).toContain('未接入')
  await user.click(within(cursorCard).getByRole('button', { name: '接入', exact: true }))
  await waitFor(() =>
    expect(api.requests).toContainEqual({
      url: '/api/skills/link',
      body: { dir: 'skills/wechat-article-demo', agent: 'cursor', linked: true },
    }),
  )
  expect(cursorCard.textContent).toContain('已接入')
  await user.click(within(cursorCard).getByRole('button', { name: '解除接入' }))
  await waitFor(() =>
    expect(api.requests).toContainEqual({
      url: '/api/skills/link',
      body: { dir: 'skills/wechat-article-demo', agent: 'cursor', linked: false },
    }),
  )

  const toggle = within(rail).getByRole('switch', { name: '启用或停用 wechat-article-demo' })
  await user.click(toggle)
  await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'))
  expect(rail.textContent).toContain('已覆盖 0 / 16 个平台')
  expect(doc.textContent).toContain('这个技能已在本机停用')
  await user.click(within(doc).getByRole('button', { name: '启用技能' }))
  await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'))
  expect(rail.textContent).toContain('已覆盖 1 / 16 个平台')

  await user.click(within(doc).getByRole('tab', { name: 'SKILL.md 正文' }))
  expect(await within(doc).findByRole('heading', { name: '写稿' })).toBeTruthy()

  await user.click(within(doc).getByRole('tab', { name: /^文件 / }))
  const preview = await within(doc).findByRole('region', { name: 'references/guide.md' })
  expect(await within(preview).findByRole('heading', { name: '本刊声音' })).toBeTruthy()
  await user.click(within(doc).getByRole('button', { name: /assets\/brief-template\.md/ }))
  const templatePreview = await within(doc).findByRole('region', { name: 'assets/brief-template.md' })
  expect(await within(templatePreview).findByRole('heading', { name: '简报模板' })).toBeTruthy()

  await user.click(within(doc).getByRole('tab', { name: '版本历史' }))
  const history = doc.querySelector('.skills-changelog') as HTMLElement
  expect(history.textContent).toContain('v1.0.1')
  expect(history.textContent).toContain('2026-12-11')
  expect(history.textContent).toContain('补充审校检查项')
})

test('异常技能显示问题清单且不可启用，空目录保留筛选与搜索', async () => {
  const user = userEvent.setup()
  const broken = skillFixture({
    name: 'broken-skill',
    dir: 'skills/broken-skill',
    description: '',
    enabled: false,
    coveredLines: [],
    body: '',
    files: ['SKILL.md'],
    templateFiles: [],
    hasVoiceGuide: false,
    issues: [
      { code: 'missing-description', message: '缺少 description' },
      { code: 'broken-link', message: '链接不存在' },
    ],
    checks: [
      { id: 'frontmatter', ok: false, detail: '' },
      { id: 'dirname', ok: true, detail: '目录名一致' },
      { id: 'links', ok: false, detail: '' },
      { id: 'changelog', ok: true, detail: '版本记录一致' },
    ],
    agents: [],
    changelog: [],
  })
  serveSkills([broken])
  renderWithProviders(<SkillsPage />)

  const doc = await screen.findByRole('region', { name: 'broken-skill' })
  expect(doc.textContent).toContain('检查发现 2 项问题')
  expect(doc.textContent).toContain('missing-description')
  expect(doc.textContent).toContain('broken-link')
  const toggle = screen.getByRole('switch', { name: '启用或停用 broken-skill' })
  expect(toggle.hasAttribute('disabled')).toBe(true)
  expect(document.querySelector('.skills-inventory')?.textContent).toContain('/ 1 项技能')
  expect(doc.textContent).toContain('校验异常')

  await user.click(screen.getByRole('tab', { name: '版本历史' }))
  expect(screen.getByText('此技能暂无版本记录')).toBeTruthy()
})
