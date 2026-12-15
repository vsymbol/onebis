import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parseArticle } from './core/article.ts'
import { checkArticle } from './core/gate.ts'

function printIssues(label: string, issues: { code: string; message: string }[]): void {
  for (const i of issues) console.error(`${label} [${i.code}] ${i.message}`)
}

const USAGE = '用法：tsx src/cli.ts lint <文件.json>'

export function runCli(argv: string[]): number {
  const [cmd, file] = argv
  if (cmd !== 'lint') {
    console.error(USAGE)
    return 2
  }
  if (!file) {
    console.error('请传入一个 .json 稿件文件')
    return 2
  }
  const raw = readFileSync(file, 'utf8')
  const article = parseArticle(raw, file)
  const r = checkArticle(article)
  if (!r.ok) printIssues('lint', r.issues)
  return r.ok ? 0 : 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exit(runCli(process.argv.slice(2)))
}
