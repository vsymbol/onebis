import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  LLM_ROOT,
  LLM_SETTINGS_FILE,
  VENV_PYTHON,
  readStoredPluginId,
  requirePlugin,
  venvReady,
  weightsReadyFor,
} from '../../local-llm/paths.mjs'
import { manuscriptRel, WRITER_PROMPT_FILE, writerPrompt } from './context.ts'

function flagValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag)
  if (index < 0) return undefined
  return process.argv[index + 1]
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const inline = flagValue('--prompt')
const user = (inline ?? (await readStdin())).trim()
if (!user) fail('请把要写的内容从标准输入传入，或使用 --prompt。')

const plugin = requirePlugin(readStoredPluginId(LLM_SETTINGS_FILE))
if (!venvReady() || !weightsReadyFor(plugin)) {
  fail('请先运行 npm run llm:ensure')
}

const args = [
  join(LLM_ROOT, 'generate.py'),
  '--plugin',
  plugin.id,
  '--system',
  writerPrompt(readFileSync(WRITER_PROMPT_FILE, 'utf8'), manuscriptRel()),
]
const maxTokens = flagValue('--max-tokens')
if (maxTokens) args.push('--max-tokens', maxTokens)

const child = spawn(VENV_PYTHON, args, {
  cwd: LLM_ROOT,
  stdio: ['pipe', 'inherit', 'inherit'],
})
child.stdin.end(user, 'utf8')
child.on('error', (err) => fail(err.message))
child.on('exit', (code) => process.exit(code ?? 1))
