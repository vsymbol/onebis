import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { studioApi } from '../src/server/viteApiPlugin.ts'

const here = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  root: here,
  // 现有容器查询中的 calc 不能被当前 lightningcss 压缩器解析；保留 CSS 原文，避免改视觉规则。
  build: { outDir: '../dist/web', emptyOutDir: true, cssMinify: false },
  plugins: [tailwindcss(), react(), studioApi()],
  optimizeDeps: {
    // 关闭依赖自动发现，网页源码直接 import 的第三方 JS 依赖都必须列进 include（CSS 除外）。
    // 漏列时开发模式直接加载依赖源码，依赖 CJS 子包的库会因缺少命名导出导致页面白屏；tests/web/viteOptimizeDeps.test.ts 核对这份名单。
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react-router',
      '@base-ui/react/autocomplete',
      '@base-ui/react/button',
      '@base-ui/react/checkbox',
      '@base-ui/react/dialog',
      '@base-ui/react/drawer',
      '@base-ui/react/field',
      '@base-ui/react/input',
      '@base-ui/react/menu',
      '@base-ui/react/popover',
      '@base-ui/react/select',
      '@base-ui/react/tabs',
      '@base-ui/react/toast',
      '@base-ui/react/toggle',
      '@base-ui/react/toggle-group',
      '@base-ui/react/tooltip',
      '@dnd-kit/core',
      '@dnd-kit/sortable',
      '@tanstack/react-query',
      '@tanstack/react-virtual',
      '@videojs/react',
      '@videojs/react/i18n',
      '@videojs/react/i18n/locales/zh-CN/register',
      '@videojs/react/icons',
      '@videojs/react/video',
      'use-sync-external-store/shim',
      'use-sync-external-store/shim/with-selector',
      'react-markdown',
      'katex',
      'remark-gfm',
      'remark-math',
      'rehype-katex',
      'rehype-slug',
      'github-slugger',
      'lucide-react',
      'mdast-util-from-markdown',
      'mdast-util-gfm',
      'mdast-util-to-string',
      'micromark-extension-gfm',
    ],
    noDiscovery: true,
  },
})
