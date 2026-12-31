import { QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { StrictMode, useEffect, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { apiText } from '../../src/locale/apiCopy.ts'
import { App } from './App'
import { bindColorSchemeStorage } from './lib/colorScheme.ts'
import { bindScrollActivity } from './lib/scrollActivity.ts'
import { bindSoundPress } from './lib/sound.ts'
import { getLocale, LocaleProvider, useLocale } from './lib/locale.tsx'
import { queryClient } from './lib/query.ts'
import { DeskAuthGate } from './lib/auth.tsx'
import { ToastProvider } from './ui/Toast'
import { TooltipProvider } from './ui/Tooltip'
import 'katex/dist/katex.min.css'
import './styles/theme.css'

bindColorSchemeStorage()
bindScrollActivity()
bindSoundPress()

function LocaleQueries({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const { locale } = useLocale()
  const skip = useRef(true)
  useEffect(() => {
    if (skip.current) {
      skip.current = false
      return
    }
    void client.invalidateQueries()
  }, [client, locale])
  return children
}

const root = document.getElementById('root')
if (!root) throw new Error(apiText(getLocale(), 'missingRoot'))

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <LocaleQueries>
          <DeskAuthGate>
            <TooltipProvider>
              <ToastProvider>
                {/* 稿件切换要在同一帧里提交新页面，视图过渡才能拍到切换后的画面。 */}
                <BrowserRouter useTransitions={false}>
                  <App />
                </BrowserRouter>
              </ToastProvider>
            </TooltipProvider>
          </DeskAuthGate>
        </LocaleQueries>
      </LocaleProvider>
    </QueryClientProvider>
  </StrictMode>,
)
