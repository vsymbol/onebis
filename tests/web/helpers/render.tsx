import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderOptions } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { DeskLeaveGate } from '../../../web/src/components/LeaveDirty.tsx'
import { LocaleProvider } from '../../../web/src/lib/locale.tsx'
import { ToastProvider } from '../../../web/src/ui/Toast.tsx'
import { TooltipProvider } from '../../../web/src/ui/Tooltip.tsx'

/** 与 main.tsx 一致的真实 Provider 栈，路由用内存路由；不 mock 业务模块。 */
export function renderWithProviders(ui: ReactElement, options: RenderOptions & { route?: string } = {}) {
  const { route = '/', ...rest } = options
  localStorage.setItem('studio-locale', 'zh')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <LocaleProvider>
        <TooltipProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[route]}>
              <DeskLeaveGate>{ui}</DeskLeaveGate>
            </MemoryRouter>
          </ToastProvider>
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
    rest,
  )
}
