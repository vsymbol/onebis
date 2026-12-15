import { createContext, useContext, useState, type ReactNode, type RefObject } from 'react'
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

  function setScene(next: SceneId) {
    if (next === scene || !scenes.includes(next)) return
    const root = rootRef.current
    const content = root?.querySelector<HTMLElement>('.device-screen-content, .device-screen')
    morphPreview(content?.querySelector('.preview-scene') ?? content, () => {
      setState({ line, selected: next })
    })
  }

  return <PreviewSceneContext.Provider value={{ options, scene, setScene }}>{children}</PreviewSceneContext.Provider>
}

export function usePreviewScene(): PreviewSceneState {
  const state = useContext(PreviewSceneContext)
  if (!state) throw new Error('Preview scenes require PreviewSceneProvider')
  return state
}

/** 所有平台共用的场景切换条。挂载在设备工具栏，不进入正文滚动区。 */
export function PreviewScenes() {
  const copy = useCopy()
  const { options, scene, setScene } = usePreviewScene()
  if (options.length <= 1) return null
  return (
    <div className="device-switch outbox-scene-switch">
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
    </div>
  )
}

/** 场景正文只有一个过渡根节点；设备导航和平台自己的导航不参加封面、标题变形。 */
export function PreviewSceneContent({ children }: { children: ReactNode }) {
  return <div className="preview-scene">{children}</div>
}
