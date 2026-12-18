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
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react-router',
      '@base-ui/react/button',
      '@base-ui/react/dialog',
      '@base-ui/react/autocomplete',
      '@base-ui/react/popover',
      '@base-ui/react/select',
      '@base-ui/react/tooltip',
      '@tanstack/react-query',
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
