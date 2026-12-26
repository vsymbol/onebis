import { useStudioModal } from '../lib/modalOpen.ts'

/** 放进按需挂载的 Base UI 弹层内容里，打开时自动登记为模态浮层。 */
export function ModalMarker() {
  useStudioModal()
  return null
}