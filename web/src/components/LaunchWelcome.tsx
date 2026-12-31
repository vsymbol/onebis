import { useCallback, useEffect, useRef } from 'react'
import { Wordmark } from './Wordmark.tsx'
import { cssTimeMs, prefersReducedMotion } from '../lib/motion.ts'

/** 动画事件缺失时，整层总时长过去后再留一点余量兜底收尾。 */
const FALLBACK_BUFFER_MS = 200

/** 幕布延迟加时长就是整层总时长：样式与兜底计时读同一组主题令牌，无样式环境退回同档默认值。 */
export function launchTotalMs(): number {
  return cssTimeMs('--delay-launch-curtain', 220) + cssTimeMs('--duration-launch-curtain', 560)
}

/** 文档完整加载后是否播放启动欢迎层；减弱动态时直接落位到真实界面。 */
export function launchWelcomeEnabled(): boolean {
  return !prefersReducedMotion()
}

/**
 * 启动欢迎层：书脊线从中央立起，onebis 逐字起落，双幕向两侧滑开，
 * 平台栏与工作区在幕布后原位淡入跟上。只覆盖在真实界面之上，不改动任何布局；
 * 全程自动，点击或按键可提前收尾。
 */
export function LaunchWelcome({ onDone }: { onDone: () => void }) {
  const settled = useRef(false)
  const finish = useCallback(() => {
    if (settled.current) return
    settled.current = true
    onDone()
  }, [onDone])

  useEffect(() => {
    const timer = window.setTimeout(finish, launchTotalMs() + FALLBACK_BUFFER_MS)
    // 在捕获阶段收下跳过键：这一下只负责收尾，不再触发键位表等界面快捷键。
    function onKey(event: KeyboardEvent) {
      event.stopPropagation()
      finish()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [finish])

  return (
    <div
      className="launch-welcome"
      aria-hidden="true"
      onPointerDown={finish}
      onAnimationEnd={(event) => {
        if (event.animationName === 'launch-curtain') finish()
      }}
    >
      <span className="launch-curtain left" />
      <span className="launch-curtain right" />
      <span className="launch-spine" />
      <Wordmark className="launch-word" animated />
    </div>
  )
}