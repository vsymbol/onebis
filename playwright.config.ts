import path from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { e2eContentStamp, freshE2eContentRoot } from './tests/e2e/contentRootPath.ts'
import { deskStorageState, e2eDeskToken } from './tests/e2e/deskAuth.ts'

// 直接运行 npx playwright test 时也固定到示例日期使用的中国时区。
process.env.TZ = 'Asia/Shanghai'

const port = Number(process.env.ONEBIS_E2E_PORT ?? 8802)
const mcpPort = Number(process.env.ONEBIS_MCP_PORT ?? 8803)
const origin = `http://127.0.0.1:${port}`
const contentRoot = freshE2eContentRoot()
const agentHome = path.join(contentRoot, '.agent-home')
const skillsStateFile = path.join(contentRoot, '.skills-state.json')
const studioConfigDir = path.join(contentRoot, '.studio-config')
process.env.ONEBIS_DESK_TOKEN = e2eDeskToken
process.env.ONEBIS_MCP_TOKEN = 'onebis-e2e-mcp-token'
process.env.STUDIO_CONFIG_DIR = studioConfigDir
process.env.STUDIO_CONTENT_ROOT = contentRoot
process.env.STUDIO_E2E_STAMP = e2eContentStamp()
process.env.ONEBIS_AGENT_HOME = agentHome
process.env.ONEBIS_SKILLS_STATE_FILE = skillsStateFile

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  globalTeardown: './tests/e2e/global-teardown.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  // 重试只用来留下 trace 并把 flaky 标红，不允许“重跑变绿”糊过去。
  failOnFlakyTests: Boolean(process.env.CI),
  timeout: 60_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: {
      // 单像素色差阈值保持 Playwright 默认 0.2；0.2% 像素容差只吸收宿主 GPU 的字体抗锯齿差异，
      // 12-26 CI 实测 387 像素（约 0.04%），比原 0.05% 容差留出约 5 倍余量。
      threshold: 0.2,
      maxDiffPixelRatio: 0.002,
    },
  },
  reporter: process.env.CI ? [['github'], ['blob', { outputDir: 'blob-report' }]] : [['list']],
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? './test-results',
  use: {
    baseURL: origin,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    // 功能类用例默认不等 CSS 过渡；验证动效和过渡编排的 spec 自行声明 no-preference。
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    storageState: deskStorageState(),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], locale: 'zh-CN' } }],
  webServer: {
    command: 'npm run web:build -- --mode e2e && npm run mcp:build && node bin/onebis-studio.mjs --port ' + port + ' --no-open',
    url: `${origin}/api/llm`,
    reuseExistingServer: false,
    // 冷启动的托管 Intel 运行器上，全新 Vite 构建可能超过 30 秒；这里包含构建时间。
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      ...process.env,
      STUDIO_CONTENT_ROOT: contentRoot,
      STUDIO_CONFIG_DIR: studioConfigDir,
      ONEBIS_AGENT_HOME: agentHome,
      ONEBIS_SKILLS_STATE_FILE: skillsStateFile,
      ONEBIS_MCP_PORT: String(mcpPort),
      ONEBIS_DESK_TOKEN: e2eDeskToken,
      ONEBIS_MCP_TOKEN: process.env.ONEBIS_MCP_TOKEN,
      STUDIO_LLM_FAKE: '1',
      STUDIO_LLM_IDLE_MS: '2500',
      STUDIO_LLM_LOAD_MS: '400',
      STUDIO_LLM_STREAM_MS: '35',
    },
  },
})
