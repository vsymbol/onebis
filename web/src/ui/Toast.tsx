import { Toast } from '@base-ui/react/toast'
import type { ReactNode } from 'react'
import { useCopy } from '../lib/locale.tsx'

const toastManager = Toast.createToastManager()

const TOAST_LIFETIME_MS = 5000

// 同一内容在其存活期内不重复弹出，撤销/重做连发保存时不会堆叠一列相同提示
const shown = new Map<string, number>()

export function notify(title: string, description?: string, timeout = TOAST_LIFETIME_MS, dedupe = true) {
  const now = Date.now()
  // 插入前清掉过期项，记录表不随会话无限增长
  for (const [key, until] of shown) {
    if (until <= now) shown.delete(key)
  }
  const key = `${title}\n${description ?? ''}`
  const until = shown.get(key)
  if (dedupe && until && until > now) return
  if (dedupe) shown.set(key, now + timeout)
  toastManager.add({ title, description, timeout })
}

function ToastList() {
  const copy = useCopy()
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      className="glass-panel pointer-events-auto max-w-full rounded-lg p-3 shadow-pop"
    >
      <Toast.Content>
        <Toast.Title className="m-0 text-sm font-medium text-ink" />
        {toast.description ? (
          <Toast.Description className="mt-1 text-sm text-muted" />
        ) : null}
      </Toast.Content>
      <Toast.Close aria-label={copy.close} className="mt-2 text-xs text-muted">
        {copy.close}
      </Toast.Close>
    </Toast.Root>
  ))
}

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider toastManager={toastManager}>
      {children}
      <Toast.Portal>
        <Toast.Viewport className="studio-toast-viewport pointer-events-none fixed bottom-4 z-50 flex w-auto max-w-80 flex-col gap-2">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}
