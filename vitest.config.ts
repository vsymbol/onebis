import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      include: ['src/**/*.ts', 'web/src/**/*.{ts,tsx}'],
      // 纯文案字典只是数据，行覆盖率没有意义；类型声明不产出可执行代码。
      exclude: ['**/*.d.ts', 'web/src/lib/copy/**'],
    },
    projects: [
      {
        test: {
          name: 'node',
          environment: 'node',
          // contentRoot.ts 把内容根复制到临时目录、设 STUDIO_CONTENT_ROOT、退出时清理。
          // 复制源固定为包内 examples/，不读取外部内容根。
          setupFiles: ['./tests/contentRoot.ts'],
          include: ['tests/**/*.test.ts'],
          exclude: ['tests/web/**'],
          // 退出清理依赖进程级钩子，用 forks 池保证每个测试文件在独立进程里跑。
          pool: 'forks',
          // 上百个测试文件会复制内容根，服务端用例还会启动 Vite。串行执行，避免内存和 I/O 争用把启动拖过默认超时。
          maxWorkers: 1,
        },
      },
      {
        test: {
          name: 'web',
          environment: 'happy-dom',
          setupFiles: ['./tests/web/setup.ts'],
          include: ['tests/web/**/*.test.{ts,tsx}'],
          pool: 'forks',
          maxWorkers: 1,
        },
      },
    ],
  },
})
