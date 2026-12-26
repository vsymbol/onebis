import { createContext, useContext, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react'
import type { PreviewScene as SceneId } from '../../../src/core/platformContent.ts'
import { platformContent } from '../../../src/core/platformContent.ts'
import { useCopy } from '../lib/locale.tsx'
import { morphPreview } from './previewSync.ts'

type PreviewSceneOption = { id: SceneId; label: string }

type PreviewSceneState = {
  options: readonly PreviewSceneOption[]
  scene: SceneId
  setScene: (scene: SceneId) => void
}

const PreviewSceneContext = createContext<PreviewSceneState | null>(null)

/** 场景状态由设备外框持有，顶栏、页面内返回和正文读取同一份选中值。 */
export function PreviewSceneProvider({ line, rootRef, children }: {
  line: string
  rootRef: RefObject<HTMLDivElement | null>
  children: ReactNode
}) {
  const scenes = platformContent(line)?.previewScenes ?? ['detail']
  const copy = useCopy().platformPreview
  const options = scenes.map((id) => ({ id, label: copy[id] }))
  const initial = line === 'wechat' && scenes.includes('body') ? 'body' : scenes[0] ?? 'detail'
  const [state, setState] = useState({ line, selected: initial })
  const selected = state.line === line ? state.selected : initial
  const scene = scenes.includes(selected) ? selected : initial

  const sceneRef = useRef(scene)
  sceneRef.current = scene
  const busyRef = useRef(false)
  const pendingRef = useRef<SceneId | null>(null)

  function startScene(next: SceneId) {
    const root = rootRef.current
    const content = root?.querySelector<HTMLElement>('.device-screen-content')
    const from = scenes.indexOf(sceneRef.current)
    const to = scenes.indexOf(next)
    busyRef.current = true
    void morphPreview(content?.querySelector('.preview-scene') ?? content, () => {
      sceneRef.current = next
      setState({ line, selected: next })
    }, to < from ? 'back' : 'forward', next).finally(() => {
      busyRef.current = false
      const queued = pendingRef.current
      pendingRef.current = null
      if (queued && queued !== sceneRef.current && scenes.includes(queued)) startScene(queued)
    })
  }

  /** 过渡期间连续点按只保留最后一次目标，等当前过渡收尾后接上，不把中途帧当成起点。 */
  function setScene(next: SceneId) {
    if (!scenes.includes(next)) return
    if (next === sceneRef.current) {
      pendingRef.current = null
      return
    }
    if (busyRef.current) {
      pendingRef.current = next
      return
    }
    startScene(next)
  }

  return <PreviewSceneContext.Provider value={{ options, scene, setScene }}>{children}</PreviewSceneContext.Provider>
}

export function usePreviewScene(): PreviewSceneState {
  const state = useContext(PreviewSceneContext)
  if (!state) throw new Error('Preview scenes require PreviewSceneProvider')
  return state
}

/** 所有平台共用的场景切换条。挂载在设备工具栏，不进入正文滚动区。
   浏览器的全屏按钮作为同一胶囊轨道的尾部动作挂进来，场景项仍留在独立的 nav 里。 */
export function PreviewScenes({ trailing }: { trailing?: ReactNode } = {}) {
  const copy = useCopy()
  const { options, scene, setScene } = usePreviewScene()
  if (options.length <= 1 && !trailing) return null
  return (
    <div className="device-switch outbox-scene-switch">
      {options.length > 1 ? (
        <nav className="seg seg--dense seg--slider seg--equal" aria-label={copy.preview.scenes}>
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              className="seg__item"
              aria-current={scene === option.id ? 'page' : undefined}
              onClick={() => setScene(option.id)}
            >
              {option.label}
            </button>
          ))}
        </nav>
      ) : null}
      {trailing}
    </div>
  )
}

/** 场景正文只有一个过渡根节点；设备导航和平台自己的导航不参加封面、标题变形。 */
const PREVIEW_CONTROL_SELECTOR = 'button, a, input, textarea, select, label, video, [role="button"], [role="textbox"], [contenteditable="true"]'

/** 点击内容进入另一个预览场景；按钮、输入框、视频等控件仍执行自己的动作。 */
export function previewOpenClick(open: () => void) {
  return (event: MouseEvent<HTMLElement>) => {
    if (event.defaultPrevented) return
    const target = event.target
    if (!(target instanceof Element)) return
    const control = target.closest(PREVIEW_CONTROL_SELECTOR)
    if (control && !control.hasAttribute('data-preview-open')) return
    open()
  }
}

export function PreviewSceneContent({ children }: { children: ReactNode }) {
  return <div className="preview-scene">{children}</div>
}
