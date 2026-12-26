import { useId, useLayoutEffect } from 'react'

const openIds = new Set<string>()
const pendingRemoval = new Map<string, symbol>()

function setStudioModal(id: string, open: boolean) {
  if (open) {
    pendingRemoval.delete(id)
    openIds.add(id)
  } else {
    openIds.delete(id)
  }
}

export function isStudioModalOpen(): boolean {
  return openIds.size > 0
}

/** 组件挂载期间登记为模态浮层；关闭或卸载时自动移除。 */
export function useStudioModal() {
  const id = useId()
  useLayoutEffect(() => {
    setStudioModal(id, true)
    return () => {
      // Esc 让弹层在同一个按键事件里同步卸载时，本次按键仍应被身后的浮层视为“模态打开”。
      const token = Symbol()
      pendingRemoval.set(id, token)
      setTimeout(() => {
        if (pendingRemoval.get(id) !== token) return
        pendingRemoval.delete(id)
        setStudioModal(id, false)
      }, 0)
    }
  }, [id])
}