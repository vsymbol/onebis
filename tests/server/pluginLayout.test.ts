import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { releaseVersion } from '../../scripts/check-release-version.mjs'
import { pythonCommand } from '../python.ts'

const studioRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

test('插件清单只声明 Agent Plugins 1.0.0 允许的字段', () => {
  const manifest = JSON.parse(readFileSync(path.join(studioRoot, 'plugin.json'), 'utf8')) as Record<string, unknown>
  expect(manifest.$schema).toBe('https://agent-plugins.org/schemas/1.0.0/plugin.schema.json')
  expect(manifest.name).toBe('onebis')
  const allowed = new Set(['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions'])
  expect(Object.keys(manifest).every((key) => allowed.has(key))).toBe(true)
  expect(manifest.license).toBe('FSL-1.1-ALv2')
})

test('mcp.json 用 stdio 启动包内服务器，命令不逃出插件根', () => {
  const config = JSON.parse(readFileSync(path.join(studioRoot, 'mcp.json'), 'utf8')) as {
    $schema: string
    mcpServers: Record<string, { type: string; command: string; args?: string[]; cwd?: string }>
  }
  expect(config.$schema).toBe('https://agent-plugins.org/schemas/1.0.0/mcp.schema.json')
  const server = config.mcpServers['onebis']
  expect(server.type).toBe('stdio')
  expect(server.command).toBe('node')
  expect(server.args).toEqual(['${PLUGIN_ROOT}/bin/onebis-mcp-stdio.mjs'])
  expect(server.cwd).toBeUndefined()
  expect(existsSync(path.join(studioRoot, 'bin/onebis-mcp-stdio.mjs'))).toBe(true)
})

test('引擎不带技能，示例技能位于 examples/skills 的直接子目录', () => {
  expect(existsSync(path.join(studioRoot, 'skills'))).toBe(false)
  const skillsDir = path.join(studioRoot, 'examples/skills')
  const children = readdirSync(skillsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  expect(children.map((entry) => entry.name)).toEqual(['wechat-article-demo'])
  const skill = readFileSync(path.join(skillsDir, 'wechat-article-demo/SKILL.md'), 'utf8')
  expect(skill.startsWith('---\nname: wechat-article-demo\n')).toBe(true)
  expect(skill).toMatch(/description: .+三个动作/)
  expect(skill).toContain('示例账号')
  expect(skill).toContain('license: CC0-1.0')
})

test('发布清单不包含包内技能，许可证与文档随包发布', () => {
  const pkg = JSON.parse(readFileSync(path.join(studioRoot, 'package.json'), 'utf8')) as {
    private?: boolean
    license?: string
    repository?: { type?: string; url?: string }
    homepage?: string
    bugs?: { url?: string }
    files: string[]
    engines?: { node?: string }
    scripts: Record<string, string>
    bin?: Record<string, string>
    dependencies: Record<string, string>
    devDependencies: Record<string, string>
  }
  expect(pkg.private).toBeUndefined()
  expect(pkg.license).toBe('FSL-1.1-ALv2')
  expect(pkg.repository).toEqual({ type: 'git', url: 'git+https://github.com/vsymbol/onebis.git' })
  expect(pkg.homepage).toBe('https://github.com/vsymbol/onebis#readme')
  expect(pkg.bugs).toEqual({ url: 'https://github.com/vsymbol/onebis/issues' })
  expect(pkg.files).not.toContain('skills')
  expect(pkg.files).toContain('examples')
  expect(pkg.files).toContain('docs')
  expect(pkg.files).toContain('dist')
  expect(pkg.files).toContain('SECURITY.md')
  expect(pkg.engines?.node).toBe('>=22.12.0')
  expect(pkg.scripts.verify).toContain('check:depcruise')
  expect(pkg.scripts.verify).toContain('check:knip')
  expect(pkg.scripts['smoke:desktop']).toBe('node scripts/desktop-smoke.mjs')
  expect(pkg.dependencies).toHaveProperty('proper-lockfile')
  expect(pkg.dependencies).not.toHaveProperty('fs-ext-extra-prebuilt')
  expect(pkg.bin?.onebis).toBe('./bin/onebis-studio.mjs')
  expect(pkg.files).toContain('CHANGELOG.md')
  expect(pkg.files).toContain('llms.txt')
  expect(pkg.files).toContain('CODE_OF_CONDUCT.md')
  expect(pkg.files).toContain('NOTICE')
  expect(pkg.files).toContain('THIRD_PARTY_NOTICES.md')
  for (const frontendOnly of ['react', 'react-dom', 'react-router', 'vite', '@vitejs/plugin-react', 'tailwindcss', '@tailwindcss/vite']) {
    expect(pkg.dependencies, `${frontendOnly} 不应成为 npx 消费者的运行时依赖`).not.toHaveProperty(frontendOnly)
    expect(pkg.devDependencies).toHaveProperty(frontendOnly)
  }
})

test('桌面图标由 1536 母版派生，平台格式完整且没有重复运行时副本', () => {
  const generated = spawnSync(pythonCommand, ['scripts/generate_desktop_icons.py', '--check'], {
    cwd: studioRoot,
    encoding: 'utf8',
  })
  expect(generated.status, generated.stdout + generated.stderr).toBe(0)

  expect(existsSync(path.join(studioRoot, 'web/public/app-icon.png'))).toBe(true)
  expect(existsSync(path.join(studioRoot, 'electron/app-icon.png'))).toBe(false)
  expect(existsSync(path.join(studioRoot, 'electron/app-icon.icns'))).toBe(true)
  expect(existsSync(path.join(studioRoot, 'electron/app-icon.ico'))).toBe(true)
  expect(existsSync(path.join(studioRoot, 'electron/app-icon-linux.png'))).toBe(true)

  const appIcon = readFileSync(path.join(studioRoot, 'web/public/app-icon.png'))
  expect([appIcon.readUInt32BE(16), appIcon.readUInt32BE(20)]).toEqual([1024, 1024])
  // 页面与设置页、预览空态、README 用的是去掉白色底的透明图标。
  expect(appIcon[25]).toBe(6)
  const iconSource1536 = readFileSync(path.join(studioRoot, 'assets/icons/app-icon-1536.png'))
  expect([iconSource1536.readUInt32BE(16), iconSource1536.readUInt32BE(20)]).toEqual([1536, 1536])

  const macIconRoot = path.join(studioRoot, 'assets/icons/Icon.icon')
  const macIcon = JSON.parse(readFileSync(path.join(macIconRoot, 'icon.json'), 'utf8')) as {
    fill: { solid: string }
    groups: { layers: { 'image-name': string }[] }[]
    'supported-platforms': { squares: string }
  }
  expect(macIcon.fill.solid).toBe('extended-srgb:1.00000,1.00000,1.00000,1.00000')
  expect(macIcon.groups[0]?.layers[0]?.['image-name']).toBe('mark.png')
  expect(existsSync(path.join(macIconRoot, 'Assets/mark.png'))).toBe(true)
  expect(existsSync(path.join(macIconRoot, 'Assets/book.png'))).toBe(false)
  expect(macIcon['supported-platforms'].squares).toBe('shared')

  const ico = readFileSync(path.join(studioRoot, 'electron/app-icon.ico'))
  expect(ico.readUInt16LE(2)).toBe(1)
  expect(ico.readUInt16LE(4)).toBe(9)
  const icoSizes = Array.from({ length: 9 }, (_, index) => {
    const offset = 6 + index * 16
    return ico[offset] === 0 ? 256 : ico[offset]
  })
  expect(icoSizes).toEqual([16, 20, 24, 32, 40, 48, 64, 128, 256])

  const linux = readFileSync(path.join(studioRoot, 'electron/app-icon-linux.png'))
  expect(linux.toString('ascii', 1, 4)).toBe('PNG')
  expect(linux.readUInt32BE(16)).toBe(512)
  expect(linux.readUInt32BE(20)).toBe(512)

  const icns = readFileSync(path.join(studioRoot, 'electron/app-icon.icns'))
  expect(icns.toString('ascii', 0, 4)).toBe('icns')
  expect(icns.readUInt32BE(4)).toBe(icns.length)
  const types = new Set<string>()
  for (let offset = 8; offset + 8 <= icns.length;) {
    types.add(icns.toString('ascii', offset, offset + 4))
    const length = icns.readUInt32BE(offset + 4)
    expect(length).toBeGreaterThan(8)
    offset += length
  }
  for (const type of ['ic07', 'ic08', 'ic09', 'ic10', 'ic11', 'ic12', 'ic13', 'ic14']) {
    expect(types.has(type), `ICNS 缺少 ${type}`).toBe(true)
  }

  const main = readFileSync(path.join(studioRoot, 'electron/main.mjs'), 'utf8')
  expect(main).toContain("? 'app-icon.ico'")
  expect(main).toContain("? 'app-icon-linux.png'")
  expect(main).toContain(": 'app-icon.icns'")
  expect(main).toContain("path.join(here, iconFile).replace('app.asar', 'app.asar.unpacked')")
  expect(main).toContain('icon: appIcon')
  expect(main).toContain("if (isMac && !app.isPackaged) app.dock.setIcon(path.join(root, 'electron/app-icon-linux.png'))")
  expect(main.match(/app\.asar\.unpacked/g)).toHaveLength(1)
}, 120_000)

test('桌面配置只引用包内真实存在的图标和入口', () => {
  const builder = readFileSync(path.join(studioRoot, 'electron-builder.yml'), 'utf8')
  expect(builder).toContain('icon: assets/icons/Icon.icon')
  expect(builder).toContain('icon: electron/app-icon.ico')
  expect(builder).toContain('icon: electron/app-icon-linux.png')
  expect(builder).toContain('dmg:\n  icon: electron/app-icon.icns')
  expect(builder).not.toContain('icon: web/public/app-icon.png')
  expect(builder).not.toContain('build/icon.png')
  expect(builder).not.toContain('build/icons')
  expect(builder).toContain('"!examples/.onebis/**/*"')
  expect(builder).toContain('THIRD_PARTY_NOTICES.md')
  expect(builder).toMatch(/^\s+- LICENSE$/m)
  expect(builder).toMatch(/^\s+- NOTICE$/m)
  const unpack = builder.split('asarUnpack:')[1]?.split('npmRebuild:')[0] ?? ''
  expect(unpack).toContain('examples/**/*')
  expect(unpack).toContain('node_modules/@napi-rs/**/*')
  expect(unpack).not.toContain('dist/**/*')
  expect(unpack).not.toContain('node_modules/**/*\n')
  expect(unpack).toContain('electron/app-icon.icns')
  expect(unpack).toContain('electron/app-icon.ico')
  expect(unpack).toContain('electron/app-icon-linux.png')
  expect(existsSync(path.join(studioRoot, 'electron/main.mjs'))).toBe(true)
  expect(readFileSync(path.join(studioRoot, 'electron/main.mjs'), 'utf8')).toContain("path.join(root, 'bin/onebis-studio.mjs')")

  const contributing = readFileSync(path.join(studioRoot, 'CONTRIBUTING.md'), 'utf8')
  expect(contributing).toContain('npm run icons:desktop')
  expect(contributing).toContain('npm run check:icons:desktop')
  expect(contributing).toContain('npm run wordmark:readme')
  expect(contributing).toContain('npm run check:wordmark:readme')
  expect(contributing).toContain('web/public/app-icon.png')
  expect(contributing).toContain('assets/icons/app-icon-1536.png')
  expect(contributing).not.toContain('build/icons')
  expect(contributing).toContain('Xcode 26')
  expect(contributing).toContain('macos-26-intel')

  const release = readFileSync(path.join(studioRoot, '.github/workflows/release.yml'), 'utf8')
  expect(release).toContain('npm run smoke:desktop --')
  expect(release).toContain('os: macos-26-intel')
  expect(release).toContain('release/win-unpacked/onebis.exe')
  expect(release).toContain('release/linux-unpacked/onebis')
  expect(release).toContain('SHA256SUMS')
})

test('macOS 关窗只收起窗口：再从程序坞打开是热启动，保留原页面不重播启动欢迎层', () => {
  const main = readFileSync(path.join(studioRoot, 'electron/main.mjs'), 'utf8')
  // 关闭按钮只收起窗口；窗口对象与页面都留着，热打开不重新加载，只有退出流程放行关闭。
  expect(main).toMatch(
    /window\.on\('close', \(event\) => \{[\s\S]*?if \(process\.platform === 'darwin' && !quitting\) \{\n\s*event\.preventDefault\(\)\n\s*window\.hide\(\)\n\s*return\n\s*\}/,
  )
  expect(main).toMatch(/window\.on\('closed', \(\) => \{\n\s*window = null\n\s*\}\)/)
  // 程序坞、再次启动与 activate 共用 showMainWindow：后台测试启动不弹窗，正常启动先显示再聚焦。
  expect(main).toMatch(
    /function showMainWindow\(\) \{\n\s*if \(backgroundLaunch\) return\n\s*if \(window\) \{\n\s*if \(window\.isMinimized\(\)\) window\.restore\(\)\n\s*window\.show\(\)\n\s*window\.focus\(\)/,
  )
  expect(main).toContain("app.on('activate', showMainWindow)")
  // 退出时先确认运行中的 AI 成稿，再把 quitting 记下，后面的窗口关闭不再被收成隐藏拦住。
  const beforeQuit = main.slice(main.indexOf("app.on('before-quit'"))
  expect(beforeQuit.indexOf('confirmExitWithRunningAiDraft()')).toBeGreaterThan(-1)
  const shutdown = beforeQuit.slice(beforeQuit.indexOf('quitting = true'))
  expect(shutdown.indexOf('quitting = true')).toBeGreaterThan(-1)
  expect(shutdown.indexOf('event.preventDefault()')).toBeGreaterThan(-1)
})

test('退出程序时仍有 AI 成稿运行：先确认，确认后才停止本地服务与 MCP', () => {
  const main = readFileSync(path.join(studioRoot, 'electron/main.mjs'), 'utf8')
  // 后台测试启动不弹确认框；本地服务通过 IPC 上报运行中的成稿数量。
  expect(main).toContain("stdio: ['ignore', 'pipe', 'pipe', 'ipc']")
  expect(main).toContain('raw.onebisAiDraft?.running')
  expect(main).toContain('function confirmExitWithRunningAiDraft()')
  expect(main).toContain("buttons: ['继续运行', '退出并停止']")
  expect(main).toContain("type: 'warning'")
  expect(main).toContain('!backgroundLaunch')
  // Windows/Linux 关窗就是退出程序，关窗前先确认；取消保留窗口和后台服务。
  expect(main).toMatch(
    /window\.on\('close', \(event\) => \{[\s\S]*?!quitting && !confirmedExit && aiDraftRunning > 0 && !backgroundLaunch/,
  )
  // 确认后把 confirmedExit 置位再 app.quit()，后续退出流程放行并杀掉本地服务子进程。
  expect(main).toContain('confirmedExit = true\n      app.quit()')
})

test('桌面应用后台启动保持隐藏且不抢焦点，验收脚本默认走后台模式', () => {
  const main = readFileSync(path.join(studioRoot, 'electron/main.mjs'), 'utf8')
  expect(main).toContain("process.env.ONEBIS_DESKTOP_BACKGROUND === '1'")
  expect(main).toContain("process.argv.includes('--background')")
  expect(main).toContain("arg === '--remote-debugging-port'")
  expect(main).toContain("arg === '--user-data-dir'")
  expect(main).toContain("if (isMac && backgroundLaunch) app.setActivationPolicy('accessory')")
  expect(main).toContain('show: !backgroundLaunch')
  expect(main).toContain('focusable: !backgroundLaunch')
  expect(main).toContain('backgroundThrottling: false')
  const smokePath = path.join(studioRoot, 'scripts/desktop-smoke.mjs')
  const syntax = spawnSync(process.execPath, ['--check', smokePath], { encoding: 'utf8' })
  expect(syntax.status, syntax.stderr).toBe(0)
  const smoke = readFileSync(smokePath, 'utf8')
  expect(smoke).toContain("'--background'")
})

test('桌面窗口无边框：画布铺到窗口顶边，顶部 36 像素标题带由页面留出', () => {
  const mainPath = path.join(studioRoot, 'electron/main.mjs')
  const syntax = spawnSync(process.execPath, ['--check', mainPath], { encoding: 'utf8' })
  expect(syntax.status, syntax.stderr).toBe(0)
  const main = readFileSync(mainPath, 'utf8')
  // macOS 保留红绿灯浮在画布上；Windows/Linux 用透明窗口控制覆盖层，高度与 --spacing-titlebar 同为 36 像素。
  expect(main).toContain("titleBarStyle: isMac ? 'hiddenInset' : 'hidden'")
  expect(main).toContain("titleBarOverlay: { color: '#00000000', symbolColor: '#8a8a8a', height: 36 }")
})

test('macOS 发布使用 Developer ID 签名与 API Key 公证', () => {
  const builder = readFileSync(path.join(studioRoot, 'electron-builder.yml'), 'utf8')
  expect(builder).toMatch(/^appId: com\.vweiwo\.onebis$/m)
  expect(builder).toMatch(/^ {2}hardenedRuntime: true$/m)
  expect(builder).toMatch(/^ {2}notarize: true$/m)

  const release = readFileSync(path.join(studioRoot, '.github/workflows/release.yml'), 'utf8')
  for (const line of [
    "if: runner.os == 'macOS'",
    "if: runner.os != 'macOS'",
    'secrets.CSC_LINK',
    'secrets.CSC_KEY_PASSWORD',
    'secrets.APPLE_API_KEY_P8',
    'secrets.APPLE_API_KEY_ID',
    'secrets.APPLE_API_ISSUER',
    'AuthKey_${APPLE_API_KEY_ID}.p8',
    'chmod 600',
    'steps.macos_prepare.outputs.key_path',
    'APPLE_API_KEY: ${{ steps.macos_prepare.outputs.key_path }}',
    'CSC_IDENTITY_AUTO_DISCOVERY: false',
    'codesign --verify --deep --strict --verbose=2 "$app"',
    "grep -F 'Authority=Developer ID Application'",
    'xcrun stapler validate "$app"',
  ]) expect(release, `release.yml 应包含：${line}`).toContain(line)
})

test('发布工作流复用 CI 时授予可复用工作流声明的同等权限', () => {
  const ci = readFileSync(path.join(studioRoot, '.github/workflows/ci.yml'), 'utf8')
  const release = readFileSync(path.join(studioRoot, '.github/workflows/release.yml'), 'utf8')
  const jobBlock = (workflow: string, name: string): string => {
    const start = workflow.search(new RegExp(`^ {2}${name}:\\s*$`, 'm'))
    if (start < 0) return ''
    const rest = workflow.slice(start + 1)
    const next = rest.search(/^ {2}[A-Za-z0-9_-]+:\s*$/m)
    return next < 0 ? rest : rest.slice(0, next)
  }
  const permissionsOf = (block: string): Record<string, string> => {
    const lines = block.match(/^ {4}permissions:\n((?: {6}[^\n]+\n?)+)/m)?.[1] ?? ''
    return Object.fromEntries(
      lines.trim().split('\n').filter(Boolean).map((line) => line.trim().split(/:\s*/, 2) as [string, string]),
    )
  }
  const verify = jobBlock(ci, 'verify')
  const caller = jobBlock(release, 'ci')
  expect(verify).not.toBe('')
  expect(caller).toContain('uses: ./.github/workflows/ci.yml')
  const required = permissionsOf(verify)
  expect(required['id-token']).toBe('write')
  const granted = permissionsOf(caller)
  for (const [permission, level] of Object.entries(required)) {
    expect(granted[permission], `release.yml 的 ci 作业应授予 ${permission}: ${level}`).toBe(level)
  }
})

test('发布标签必须与所有清单版本一致', () => {
  const versions = { 'package.json': '0.1.0', 'plugin.json': '0.1.0' }
  expect(releaseVersion('v0.1.0', versions)).toBe('0.1.0')
  expect(() => releaseVersion('0.1.0', versions)).toThrow('vX.Y.Z')
  expect(() => releaseVersion('v0.2.0', versions)).toThrow('不一致')
  expect(() => releaseVersion('v0.1.0', { ...versions, 'plugin.json': '0.2.0' })).toThrow('plugin.json')
})
