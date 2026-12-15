import { parseHost, renderMcpConfig } from '../src/mcpConfig.ts'
import { MCP_HOSTS } from '../src/mcpHosts.ts'

const args = process.argv.slice(2)
function flag(name: string): string | undefined {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

if (args.includes('--help') || args.includes('-h')) {
  process.stdout.write(`用法：npm run mcp:config -- --host <宿主> [--transport http|stdio]\n\n宿主：${MCP_HOSTS.map((host) => host.id).join('、')}\n`)
  process.exit(0)
}

try {
  const transportFlag = flag('--transport') ?? 'http'
  if (transportFlag !== 'http' && transportFlag !== 'stdio') {
    throw new Error('--transport 只能是 http 或 stdio')
  }
  const host = parseHost(flag('--host') ?? 'generic')
  process.stdout.write(renderMcpConfig(host, transportFlag))
} catch (err) {
  process.stderr.write(`${err instanceof Error ? err.message : err}\n`)
  process.exit(1)
}
