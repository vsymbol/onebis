import type { StudioCopy } from '../lib/copy/index.ts'
import { runCopyTask } from '../lib/copyFeedback.ts'

async function runCodeAction(button: HTMLButtonElement, chrome: StudioCopy['codeChrome']): Promise<void> {
  const block = button.closest('.code-block')
  if (!block) return
  if (button.dataset.codeAction === 'expand') {
    const expanded = block.classList.toggle('is-expanded')
    button.textContent = expanded ? chrome.collapse : chrome.expand
    button.setAttribute('aria-expanded', String(expanded))
    return
  }
  const source = block.querySelector('[data-code-source]')?.textContent ?? ''
  await runCopyTask(() => navigator.clipboard.writeText(source)).catch(() => undefined)
}

/** 预览正文是 HTML 字符串，代码按钮统一在预览容器上委托处理。 */
export function handlePreviewCodeClick(target: EventTarget | null, chrome: StudioCopy['codeChrome']): boolean {
  if (!(target instanceof HTMLElement)) return false
  const action = target.closest<HTMLButtonElement>('button[data-code-action]')
  if (!action) return false
  void runCodeAction(action, chrome)
  return true
}
