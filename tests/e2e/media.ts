import type { Page } from '@playwright/test'

/**
 * GitHub 托管的 macOS 运行器可能开启“降低透明度”，此时页面按不透明外观渲染。
 * 布局断言与截图基线都按正常的半透明外观生成，所以在这里固定该媒体特性。
 */
export async function assumeNormalTransparency(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }],
  })
}
