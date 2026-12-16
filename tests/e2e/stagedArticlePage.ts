import type { Page } from '@playwright/test'

/** 浏览器用例先关页面，避免未完成的自动保存在临时目录删除后继续写文件。 */
export async function cleanupStagedArticle(page: Page, fixture: { cleanup: () => void }): Promise<void> {
  if (!page.isClosed()) await page.close()
  fixture.cleanup()
}
