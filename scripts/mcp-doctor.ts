import { runDoctor } from '../src/mcpDoctor.ts'

const report = await runDoctor()
for (const check of report.checks) {
  process.stdout.write(`${check.ok ? 'ok' : 'fail'}  ${check.name}  ${check.detail}\n`)
}
process.exit(report.ok ? 0 : 1)
