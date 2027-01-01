/** @type {import('dependency-cruiser').IConfiguration} */
const entryPaths = [
  '^src/(cli|mcp)\\.ts$',
  '^src/llm/(generateCli|regression)\\.ts$',
  '^src/server/(desk|productionDesk)\\.ts$',
  '^web/src/main\\.tsx$',
  '^scripts/(mcp-config|mcp-doctor|verify-onboarding)\\.ts$',
]

const config = {
  forbidden: [
    {
      name: 'no-unreachable',
      severity: 'error',
      comment: '应用模块必须从入口可达，不得保留无人引用的遗留代码。',
      from: { path: entryPaths },
      to: { path: '^(src|web/src)/', pathNot: [...entryPaths, '\\.d\\.ts$'], reachable: false },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: '模块不得互相引用。',
      from: {},
      to: { circular: true },
    },
    {
      name: 'studio-server-is-top',
      severity: 'error',
      comment: 'server 是运行形态入口，core、lines、llm 不得反向引用 server。',
      from: { path: '^src/(core|lines|llm)/' },
      to: { path: '^src/server/' },
    },
    {
      name: 'studio-core-not-lines',
      severity: 'error',
      comment: 'core 是稿件与平台共用层，不得引用平台线 lines。',
      from: { path: '^src/core/' },
      to: { path: '^src/lines/' },
    },
    {
      name: 'studio-core-not-llm',
      severity: 'error',
      comment: '稿件核心不得依赖可替换的模型适配层；通用文本能力放在 core。',
      from: { path: '^src/core/' },
      to: { path: '^src/llm/' },
    },
    {
      name: 'studio-lines-not-cross',
      severity: 'error',
      comment: '平台线之间不互相 import，共用逻辑下沉 core。',
      from: { path: '^src/lines/' },
      to: { path: '^src/lines/' },
    },
  ],
  options: {
    tsConfig: { fileName: 'tsconfig.depcruise.json' },
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: '(^|/)(node_modules|dist|coverage|vendor|test-results)(/|$)',
    },
    moduleSystems: ['amd', 'cjs', 'es6', 'tsd'],
  },
}

export default config
