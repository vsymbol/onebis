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
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
)
