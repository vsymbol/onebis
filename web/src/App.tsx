import { Outlet, Route, Routes } from 'react-router'
import { lazy, Suspense } from 'react'
import { DeskShell } from './components/DeskShell.tsx'
import { Home } from './pages/Home'
import { LlmPage } from './pages/Llm'
import { SkillsPage } from './pages/Skills'
import { McpPage } from './pages/Mcp'
import { SettingsPage } from './pages/Settings'
import { OutboxDesk } from './pages/OutboxDesk'
import { Position } from './pages/Position'
import { Standards } from './pages/Standards'
import { VideoDesk } from './pages/DouyinDesk'
import { WechatArticles } from './pages/WechatArticles'
import { OUTBOX_LINES } from '../../src/core/outboxRoutes.ts'
import { VIDEO_LINES } from '../../src/core/kindBase.ts'

const uiGalleryEnabled = import.meta.env.DEV || import.meta.env.MODE === 'e2e'
const UiGallery = uiGalleryEnabled
  ? lazy(() => import('./pages/UiGallery').then((mod) => ({ default: mod.UiGallery })))
  : () => null

function WechatDesk() {
  return (
    <div className="desk-col">
      <Outlet />
    </div>
  )
}

export function App() {
  return (
    <DeskShell>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/llm" element={<LlmPage />} />
        <Route path="/skills" element={<SkillsPage />} />
        <Route path="/mcp" element={<McpPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        {uiGalleryEnabled ? (
          <Route
            path="/__ui"
            element={
              <Suspense fallback={null}>
                <UiGallery />
              </Suspense>
            }
          />
        ) : null}
        <Route path="/wechat" element={<WechatDesk />}>
          <Route index element={<WechatArticles />} />
          <Route path="articles/:id" element={<WechatArticles />} />
          <Route path="account" element={<Position />} />
          <Route path="standards" element={<Standards line="wechat" />} />
        </Route>
        {OUTBOX_LINES.map((line) => (
          <Route key={line} path={`/${line}/*`} element={<OutboxDesk line={line} />} />
        ))}
        {VIDEO_LINES.map((line) => (
          <Route key={line} path={`/${line}/*`} element={<VideoDesk line={line} />} />
        ))}
      </Routes>
    </DeskShell>
  )
}
