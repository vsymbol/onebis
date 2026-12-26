import { Toast } from '@base-ui/react/toast'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCopy } from '../lib/locale.tsx'

const toastManager = Toast.createToastManager()

const TOAST_LIFETIME_MS = 5000
// 单行短提示用胶囊；带说明或标题过长（会折行）时用圆角卡片，避免两行文字把胶囊撑变形。
const PILL_MAX_CHARS = 20

function toastShape(title: ReactNode, description?: ReactNode): 'rounded-full' | 'rounded-xl' {
  if (description) return 'rounded-xl'
  const text = typeof title === 'string' ? title : ''
  return [...text].length <= PILL_MAX_CHARS ? 'rounded-full' : 'rounded-xl'
}

// 同一内容在其存活期内不叠加：dedupe 为真直接忽略，为假（复制等连续操作）把同一条提示续时。
const shown = new Map<string, { until: number; id: string }>()

export function notify(title: string, description?: string, timeout = TOAST_LIFETIME_MS, dedupe = true) {
  const now = Date.now()
  // 插入前清掉过期项，记录表不随会话无限增长
  for (const [key, entry] of shown) {
    if (entry.until <= now) shown.delete(key)
  }
  const key = `${title}\n${description ?? ''}`
  const active = shown.get(key)
  if (active && active.until > now) {
    if (dedupe) return
    toastManager.add({ id: active.id, title, description, timeout })
    shown.set(key, { until: now + timeout, id: active.id })
    return
  }
  const id = toastManager.add({ title, description, timeout })
  shown.set(key, { until: now + timeout, id })
}

function ToastList() {
  const copy = useCopy()
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      className={`studio-toast glass-panel pointer-events-auto flex max-w-full items-center gap-2.5 px-3 py-2 ${toastShape(
        toast.title,
        toast.description,
      )}`}
    >
      <Toast.Content className="min-w-0">
        <Toast.Title className="m-0 text-sm font-medium break-words text-ink" />
        {toast.description ? (
          <Toast.Description className="mt-0.5 text-xs break-words text-muted" />
        ) : null}
      </Toast.Content>
      {toast.description ? (
        <Toast.Close
          aria-label={copy.close}
          title={copy.close}
          className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-ink"
        >
          <X className="size-3.5" aria-hidden />
        </Toast.Close>
      ) : null}
    </Toast.Root>
  ))
}

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider toastManager={toastManager}>
      {children}
      <Toast.Portal>
        <Toast.Viewport className="studio-toast-viewport pointer-events-none fixed bottom-4 z-[var(--z-toast)] flex w-auto max-w-80 flex-col gap-2">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}
