import { useEffect, useRef, useState, type RefObject } from 'react'

/**
 * 受控字段的更新令牌：只在 AI 成稿运行期间、值发生变化时递增，
 * 用来重放字段卡片的刷新提示，不影响正常输入时的渲染开销。
 */
export function useValuePulse(value: string, enabled: boolean): number {
  const [token, setToken] = useState(0)
  const previous = useRef(value)
  useEffect(() => {
    if (previous.current === value) return
    previous.current = value
    if (enabled) setToken((current) => current + 1)
  }, [value, enabled])
  return token
}

/**
 * 流式写回时跟随滚动区底部；用户主动向上滚动后停止跟随，回到底部后恢复。
 * trigger 只在字段内容变化时递增，因此不会因本地重渲染或滚动本身触发。
 */
export function useDraftTailFollow<T extends HTMLElement>(
  scrollRef: RefObject<T | null>,
  resetKey: string,
  trigger: string | number,
): void {
  const followTailRef = useRef(true)
  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller) return
    followTailRef.current = true
    const sync = () => {
      followTailRef.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80
    }
    sync()
    scroller.addEventListener('scroll', sync, { passive: true })
    return () => scroller.removeEventListener('scroll', sync)
  }, [scrollRef, resetKey])
  useEffect(() => {
    if (!trigger || !followTailRef.current) return
    const scroller = scrollRef.current
    if (!scroller) return
    const frame = requestAnimationFrame(() => {
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [scrollRef, trigger])
}
