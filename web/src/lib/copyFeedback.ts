import { notify } from '../ui/Toast'
import { copyOf } from './copy/index.ts'
import { getLocale } from './locale.tsx'

export function notifyCopied(): void {
  // 连续复制是多次独立操作，不能因为提示文字相同而吞掉后一次反馈。
  notify(copyOf(getLocale()).copied, undefined, undefined, false)
}

export function notifyCopyFailed(error?: unknown): void {
  const copy = copyOf(getLocale())
  const detail = error instanceof Error ? error.message : ''
  notify(copy.copyFailed, detail || undefined, undefined, false)
}

export function notifyImageCopyResult(result: 'copied' | 'downloaded'): void {
  const copy = copyOf(getLocale())
  notify(result === 'downloaded' ? copy.outbox.downloaded : copy.blockUi.copied, undefined, undefined, false)
}

export function notifyImageCopyFailed(): void {
  notify(copyOf(getLocale()).blockUi.notCopied, undefined, undefined, false)
}

/** 复制动作返回 handled 表示已经接管后续提示，不再弹出通用“已复制”。 */
export type CopyResult = void | 'handled'

/** 文本复制的唯一反馈出口。调用方负责捕获重新抛出的错误并恢复局部状态。 */
export async function runCopyTask(task: () => CopyResult | Promise<CopyResult>): Promise<void> {
  try {
    const result = await task()
    if (result !== 'handled') notifyCopied()
  } catch (error) {
    notifyCopyFailed(error)
    throw error
  }
}
