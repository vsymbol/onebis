import { useEffect, useRef, type CSSProperties } from 'react'
import { cssTimeMs, prefersReducedMotion } from '../lib/motion.ts'

/** 触发按钮在视口中的矩形；光环与纸屑从这里向外散开。 */
export type CelebrationOrigin = { x: number; y: number; width: number; height: number }

const COLORS = ['#4f6fd6', '#2f8a5f', '#c99239', '#8ea7ee', '#3a352d']
const FLAKES = 12

type Piece = {
  x: number
  y: number
  w: number
  h: number
  vy: number
  sway: number
  phase: number
  rot: number
  vr: number
  color: string
  delay: number
}

/**
 * 缺口清零的一次性庆祝：徽章旁光环 + ≤12 片品牌色纸屑，再加一层全屏彩带雨画布。
 * 全部 pointer-events: none、aria-hidden，1.7s 内结束；prefers-reduced-motion 下不创建任何粒子。
 * 以 `popover="manual"` 进浏览器 top layer：不用 z-index，也不手写 portal。
 */
export function Celebration({ origin }: { origin: CelebrationOrigin | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const reduced = useRef(prefersReducedMotion())

  useEffect(() => {
    const layer = layerRef.current
    if (!layer || typeof layer.showPopover !== 'function') return
    layer.showPopover()
    return () => {
      if (layer.matches(':popover-open')) layer.hidePopover()
    }
  }, [])

  useEffect(() => {
    if (reduced.current) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const vw = window.innerWidth
    const vh = window.innerHeight
    canvas.width = Math.round(vw * dpr)
    canvas.height = Math.round(vh * dpr)
    const rainMs = cssTimeMs('--duration-confetti-rain', 1700)
    const count = 72
    const pieces: Piece[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * vw,
      y: -20 - Math.random() * vh * 0.45,
      w: 5 + Math.random() * 5,
      h: 8 + Math.random() * 8,
      vy: 320 + Math.random() * 360,
      sway: 14 + Math.random() * 30,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 7,
      color: COLORS[i % COLORS.length]!,
      delay: Math.random() * 420,
    }))
    let raf = 0
    const start = performance.now()
    const frame = (now: number) => {
      const t = now - start
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, vw, vh)
      const fadeMs = Math.max(160, rainMs * 0.19)
      const fade = t > rainMs - fadeMs ? Math.max(0, (rainMs - t) / fadeMs) : 1
      ctx.globalAlpha = fade
      for (const p of pieces) {
        const local = (t - p.delay) / 1000
        if (local < 0) continue
        const y = p.y + p.vy * local
        if (y > vh + 30) continue
        const x = p.x + Math.sin(local * 2.4 + p.phase) * p.sway
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(p.rot + p.vr * local)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        ctx.restore()
      }
      ctx.globalAlpha = 1
      if (t < rainMs) raf = requestAnimationFrame(frame)
      else ctx.clearRect(0, 0, vw, vh)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  if (reduced.current) return null

  const flakeMs = cssTimeMs('--duration-celebration-flake', 700)
  const flakes = origin
    ? Array.from({ length: FLAKES }, (_, i) => {
        const angle = ((-152 + (i / (FLAKES - 1)) * 124) * Math.PI) / 180
        const dist = 34 + Math.random() * 32
        const dx = Math.cos(angle) * dist * (i % 2 ? 0.85 : 1.15)
        const dy = Math.sin(angle) * dist * 0.72 - 4
        const w = 5 + (i % 3) * 2
        const h = i % 4 === 0 ? 10 : 5
        const style = {
          left: `${origin.x + origin.width / 2}px`,
          top: `${origin.y + origin.height / 2}px`,
          width: `${w}px`,
          height: `${h}px`,
          background: COLORS[i % COLORS.length],
          borderRadius: i % 3 === 0 ? '999px' : '1px',
          '--dx': `${dx.toFixed(0)}px`,
          '--dy': `${dy.toFixed(0)}px`,
          '--rot': `${(i % 2 ? 1 : -1) * (140 + i * 23)}deg`,
          '--dur': `${flakeMs - 100 + (i % 4) * 55}ms`,
          '--delay': `${(i % 3) * 28}ms`,
        } as CSSProperties
        return <i key={i} className="celebration-flake" style={style} />
      })
    : null

  return (
    <div ref={layerRef} className="celebration" popover="manual" aria-hidden="true">
      <canvas ref={canvasRef} className="celebration-rain" />
      {origin ? (
        <>
          <span
            className="celebration-ring"
            style={{
              left: `${origin.x - 5}px`,
              top: `${origin.y - 5}px`,
              width: `${origin.width + 10}px`,
              height: `${origin.height + 10}px`,
            }}
          />
          {flakes}
        </>
      ) : null}
    </div>
  )
}