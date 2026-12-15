import { createItem, saveItem, setItemStage } from '../../src/channels/service.ts'
import { withFileLock } from '../../src/core/fileLock.ts'

const [mode, ...args] = process.argv.slice(2)

async function startAt(raw: string | undefined): Promise<void> {
  const at = Number(raw ?? 0)
  const delay = at - Date.now()
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
}

if (mode === 'setup') {
  const result = await createItem('x', '并发初始稿', { body: '初始正文' })
  if (!result.ok) throw new Error(result.error.message)
  console.log(JSON.stringify({ ok: true, data: { id: result.data.id, revision: result.data.revision } }))
} else if (mode === 'save') {
  const [at, id, revision, body] = args
  await startAt(at)
  const result = await saveItem('x', id!, { body: body! }, revision!)
  console.log(JSON.stringify(result))
} else if (mode === 'stage') {
  const [at, id, revision] = args
  await startAt(at)
  const result = await setItemStage('x', id!, 'review', revision!)
  console.log(JSON.stringify(result))
} else if (mode === 'hold-lock') {
  await withFileLock(args[0]!, () => {
    console.log('locked')
    return new Promise<void>(() => {})
  })
} else if (mode === 'create') {
  const [at, title] = args
  await startAt(at)
  const result = await createItem('x', title!)
  console.log(JSON.stringify(result))
} else {
  throw new Error(`未知探针模式：${mode}`)
}
