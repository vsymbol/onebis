// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http } from 'msw'
import { beforeEach, expect, test, vi } from 'vitest'
import { LlmFieldWrite } from '../../web/src/components/LlmFieldWrite.tsx'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'
import { sse } from './helpers/sse.ts'

const baseProps = {
  articleId: '03',
  stage: '起草',
  field: '段落',
  preferenceKey: 'body.paragraph',
  value: '旧句。',
  disabled: false,
  neighbors: { before: '前文。' },
}

function renderWrite(onAccept: (text: string) => void, onBusy = vi.fn()) {
  renderWithProviders(<LlmFieldWrite {...baseProps} onAccept={onAccept} onBusy={onBusy} />)
  return { onBusy }
}

async function openWrite(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '写稿' }))
  return screen.findByRole('dialog', { name: '写稿' })
}

beforeEach(() => {
  localStorage.clear()
})

test('流式写稿后进入差异审阅，采用把结果写回字段', async () => {
  const bodies: unknown[] = []
  server.use(
    http.post('/api/llm/generate', async ({ request }) => {
      bodies.push(await request.json())
      return sse([
        'data: {"status":"loading"}\n\n',
        'data: {"reasoning":"先看原文。"}\n\n',
        'data: {"status":"generating"}\n\n',
        'data: {"delta":"新句。","index":0}\n\n',
        'data: {"done":true,"usage":{"at":1700,"promptTokens":12,"completionTokens":3,"durationMs":420},"truncated":[]}\n\n',
      ])
    }),
  )
  const user = userEvent.setup()
  const onAccept = vi.fn()
  const { onBusy } = renderWrite(onAccept)
  const dialog = await openWrite(user)

  await user.type(within(dialog).getByLabelText('写作要求'), '写短一点')
  await user.click(within(dialog).getByRole('button', { name: '写稿' }))

  await waitFor(() => expect(bodies).toHaveLength(1))
  expect(bodies[0]).toMatchObject({
    articleId: '03',
    stage: '起草',
    field: '段落',
    currentText: '旧句。',
    instruction: '写短一点',
    schemes: ['clarify'],
    neighbors: { before: '前文。' },
  })
  const apply = await screen.findByRole('button', { name: '采用勾选的 1 处改动' })
  const review = apply.closest('.llm-write-pop') as HTMLElement
  expect(review.querySelector('.llm-think')?.textContent).toContain('先看原文。')
  expect(review.textContent).toContain('旧句。')
  expect(review.textContent).toContain('新句。')

  await user.click(apply)
  expect(onAccept).toHaveBeenCalledWith('新句。')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(onBusy.mock.calls.map(([busy]) => busy)).toEqual([true, false])
  expect(screen.getByRole('button', { name: '写稿' })).toBeTruthy()
})

test('审阅切到编辑模式后采用手动修改的生成结果', async () => {
  server.use(
    http.post('/api/llm/generate', () =>
      sse(['data: {"delta":"更新句。","index":0}\n\n', 'data: {"done":true,"truncated":[]}\n\n']),
    ),
  )
  const user = userEvent.setup()
  const onAccept = vi.fn()
  renderWrite(onAccept)
  const dialog = await openWrite(user)
  await user.click(within(dialog).getByRole('button', { name: '写稿' }))

  await screen.findByRole('button', { name: '采用勾选的 1 处改动' })
  await user.click(screen.getByRole('button', { name: '编辑' }))
  const edit = screen.getByLabelText('编辑生成结果') as HTMLTextAreaElement
  expect(edit.value).toBe('更新句。')
  await user.clear(edit)
  await user.type(edit, '手动改过。')
  await user.click(screen.getByRole('button', { name: '采用' }))

  expect(onAccept).toHaveBeenCalledWith('手动改过。')
})

test('生成被截断时自动续写一次再进入审阅', async () => {
  const bodies: Array<Record<string, unknown>> = []
  server.use(
    http.post('/api/llm/generate', async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>)
      return bodies.length === 1
        ? sse([
            'data: {"delta":"前半段","index":0}\n\n',
            'data: {"done":true,"usage":{"at":1,"promptTokens":1,"completionTokens":1,"durationMs":1},"truncated":[0]}\n\n',
          ])
        : sse([
            'data: {"delta":"后半段","index":0}\n\n',
            'data: {"done":true,"usage":{"at":2,"promptTokens":1,"completionTokens":1,"durationMs":1},"truncated":[]}\n\n',
          ])
    }),
  )
  const user = userEvent.setup()
  const onAccept = vi.fn()
  renderWrite(onAccept)
  const dialog = await openWrite(user)
  await user.click(within(dialog).getByRole('button', { name: '写稿' }))

  const apply = await screen.findByRole('button', { name: '采用勾选的 1 处改动' })
  expect(bodies).toHaveLength(2)
  expect(bodies[1]).toMatchObject({
    currentText: '前半段',
    schemes: ['clarify'],
  })
  expect(String(bodies[1]?.instruction)).toContain('从中断处继续写完当前栏位，不要重复已写内容。')

  await user.click(apply)
  expect(onAccept).toHaveBeenCalledWith('前半段后半段')
})

test('流中途报错时保留已生成文字供审阅和采用', async () => {
  server.use(
    http.post('/api/llm/generate', () =>
      sse(['data: {"delta":"部分草稿","index":0}\n\n', 'data: {"error":"模型中断"}\n\n']),
    ),
  )
  const user = userEvent.setup()
  const onAccept = vi.fn()
  renderWrite(onAccept)
  const dialog = await openWrite(user)
  await user.click(within(dialog).getByRole('button', { name: '写稿' }))

  expect(await screen.findByRole('alert')).toHaveProperty('textContent', '模型中断')
  const apply = screen.getByRole('button', { name: '采用勾选的 1 处改动' })
  await user.click(apply)
  expect(onAccept).toHaveBeenCalledWith('部分草稿')
})
