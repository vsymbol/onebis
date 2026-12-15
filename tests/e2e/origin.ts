import { test } from '@playwright/test'

export function e2eOrigin(): string {
  const baseURL = test.info().project.use.baseURL
  if (!baseURL) throw new Error('Playwright 必须配置 baseURL')
  return new URL(baseURL).origin
}
