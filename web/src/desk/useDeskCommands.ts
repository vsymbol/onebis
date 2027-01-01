import { useEffect, useEffectEvent } from 'react'
import { isDeskCommand } from '../lib/deskCommand.ts'
import { runCopyTask, type CopyResult } from '../lib/copyFeedback.ts'

export type DeskCommandHandlers = {
  /** 复制当前稿：公众号全文、小红书/知乎正文、抖音脚本。 */
  copy?: () => CopyResult | Promise<CopyResult>
  /** 把当前稿标为审校。 */
  approve?: () => void | Promise<void>
  /** 开合第三栏预览。 */
  preview?: () => void
  /** 展开版本历史。 */
  versions?: () => void
}

/**
 * 命令面板动作（复制、标为审校、开合预览）的接收端。
 * 各渠道只提供动作，监听和分发方式完全一致。
 */
export function useDeskCommands(handlers: DeskCommandHandlers): void {
  const run = useEffectEvent((event: Event) => {
    const action = 'detail' in event ? (event as CustomEvent).detail : null
    if (!isDeskCommand(action)) return
    if (action === 'copy' && handlers.copy) void runCopyTask(handlers.copy).catch(() => {})
    if (action === 'review') void Promise.resolve(handlers.approve?.()).catch(() => {})
    if (action === 'preview') handlers.preview?.()
    if (action === 'versions') handlers.versions?.()
  })

  useEffect(() => {
    function onCommand(event: Event) {
      run(event)
    }
    window.addEventListener('studio-desk', onCommand)
    return () => window.removeEventListener('studio-desk', onCommand)
  }, [])
}
