import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'release/**',
      'coverage/**',
      'local-llm/**',
      '.venv/**',
      'test-results/**',
      '.tmp/**',
      '**/*.mjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['src/core/**/*.ts', 'src/channels/**/*.ts', 'src/lines/**/*.ts', 'src/config.ts'],
    ignores: ['src/core/atomicFile.ts', 'src/core/activity.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='writeFileSync']",
          message: '数据文件请使用 writeFileAtomic 或 writeAllowedJson，避免进程中断留下半截文件。',
        },
      ],
    },
  },
  {
    files: ['tests/e2e/**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='waitForTimeout']",
          message: '不要用固定毫秒等待：改用 web-first 断言、expect.poll、事件等待，或 tests/e2e/motion.ts 的 settleAnimations / settleLayout / settleBox / settleScroll。',
        },
      ],
    },
  },
  {
    // 输入延迟采样前必须让聚焦、首排和事件登记稳定一段固定时间，这是唯一的固定等待例外。
    files: ['tests/e2e/typing-perf.spec.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
)
